//! Cloudflare Worker: static site + /api. Rooms and the leaderboard are Durable Objects.
use std::cell::RefCell;
use std::rc::Rc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sim::config::SERVER_TICK;
use sim::net::{decode_c2s, encode_full, encode_pong, encode_snapshot, encode_welcome, C2S};
use sim::world::World;
use worker::*;

const TOP_N: usize = 50;

fn valid_code(c: &str) -> bool {
    (3..=8).contains(&c.len()) && c.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
}

#[event(fetch)]
async fn fetch(req: Request, env: Env, _ctx: Context) -> Result<Response> {
    let path = req.path();
    if path == "/api/leaderboard" && req.method() == Method::Get {
        let stub = env.durable_object("LEADERBOARD")?.id_from_name("global")?.get_stub()?;
        return stub.fetch_with_str("https://leaderboard/top").await;
    }
    if let Some(code) = path.strip_prefix("/api/room/").and_then(|r| r.strip_suffix("/ws")) {
        if !valid_code(code) {
            return Response::error("bad room code", 400);
        }
        if req.headers().get("Upgrade")?.as_deref() != Some("websocket") {
            return Response::error("expected websocket", 426);
        }
        let stub = env.durable_object("ROOM")?.id_from_name(code)?.get_stub()?;
        return stub.fetch_with_request(req).await;
    }
    Response::error("not found", 404)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Entry {
    team: String,
    players: Vec<String>,
    score: u32,
    /// Highest player level in the team.
    level: u32,
    /// Stage reached (1-based). Older entries have none.
    #[serde(default)]
    stage: u32,
    time: f32,
    bosses: u32,
    kills: u32,
    date: f64,
}

// ------------------------------------------------------------------ Room

struct Inner {
    world: World,
    code: String,
    sockets: Vec<(usize, WebSocket)>,
    /// Everyone who played this run, including people who left.
    roster: Vec<String>,
    running: bool,
    submitted: bool,
}

impl Inner {
    fn entry(&mut self) -> Option<Entry> {
        let w = &self.world;
        if self.submitted || !w.started || w.score < 1.0 {
            return None;
        }
        self.submitted = true;
        Some(Entry {
            team: self.code.clone(),
            players: self.roster.clone(),
            score: w.score as u32,
            level: w.players.iter().filter(|p| p.active).map(|p| p.level).max().unwrap_or(1),
            stage: w.stage + 1,
            time: w.time,
            bosses: w.bosses_killed,
            kills: w.kills,
            date: Date::now().as_millis() as f64,
        })
    }
    fn pid(&self, ws: &WebSocket) -> Option<usize> {
        self.sockets.iter().find(|(_, s)| s == ws).map(|(p, _)| *p)
    }
}

#[durable_object]
pub struct Room {
    state: State,
    env: Env,
    inner: Rc<RefCell<Inner>>,
}

async fn submit(env: &Env, e: Entry) {
    let res = async {
        let stub = env.durable_object("LEADERBOARD")?.id_from_name("global")?.get_stub()?;
        let mut init = RequestInit::new();
        init.with_method(Method::Post).with_body(Some(serde_json::to_string(&e)?.into()));
        stub.fetch_with_request(Request::new_with_init("https://leaderboard/submit", &init)?).await
    }
    .await;
    if let Err(err) = res {
        console_error!("leaderboard submit failed: {err}");
    }
}

impl Room {
    fn ensure_loop(&self) {
        if std::mem::replace(&mut self.inner.borrow_mut().running, true) {
            return;
        }
        let inner = self.inner.clone();
        let env = self.env.clone();
        wasm_bindgen_futures::spawn_local(async move {
            let step = (SERVER_TICK * 1000.0) as u64;
            let mut last = Date::now().as_millis();
            let mut next = last + step;
            loop {
                // Sleep to a fixed deadline so work time does not stretch the tick.
                Delay::from(Duration::from_millis(next.saturating_sub(Date::now().as_millis()))).await;
                let now = Date::now().as_millis();
                next = (next + step).max(now + 1);
                let dt = ((now - last) as f32 / 1000.0).clamp(0.0, 0.1);
                last = now;
                let (entry, stop) = {
                    let mut g = inner.borrow_mut();
                    if g.sockets.is_empty() {
                        g.running = false;
                        (g.entry(), true)
                    } else {
                        g.world.tick(dt);
                        let g = &mut *g;
                        g.sockets.retain(|(pid, ws)| ws.send_with_bytes(encode_snapshot(&g.world, Some(*pid))).is_ok());
                        g.world.events.clear();
                        (if g.world.over { g.entry() } else { None }, false)
                    }
                };
                if let Some(e) = entry {
                    submit(&env, e).await;
                }
                if stop {
                    break;
                }
            }
        });
    }

    fn drop_socket(&self, ws: &WebSocket) {
        let mut g = self.inner.borrow_mut();
        if let Some(pid) = g.pid(ws) {
            g.world.remove_player(pid);
            g.sockets.retain(|(_, s)| s != ws);
        }
    }
}

impl DurableObject for Room {
    fn new(state: State, env: Env) -> Self {
        let seed = (Date::now().as_millis() as u32) ^ 0x9e37_79b9;
        Room {
            state,
            env,
            inner: Rc::new(RefCell::new(Inner {
                world: World::new(seed),
                code: String::new(),
                sockets: Vec::new(),
                roster: Vec::new(),
                running: false,
                submitted: false,
            })),
        }
    }

    async fn fetch(&self, req: Request) -> Result<Response> {
        let code = req.path().trim_start_matches("/api/room/").trim_end_matches("/ws").to_string();
        let pair = WebSocketPair::new()?;
        self.state.accept_web_socket(&pair.server);
        self.inner.borrow_mut().code = code;
        Response::from_websocket(pair.client)
    }

    async fn websocket_message(&self, ws: WebSocket, msg: WebSocketIncomingMessage) -> Result<()> {
        let WebSocketIncomingMessage::Binary(bytes) = msg else { return Ok(()) };
        let Some(m) = decode_c2s(&bytes) else { return Ok(()) };
        let mut g = self.inner.borrow_mut();
        let pid = g.pid(&ws);
        match (m, pid) {
            (C2S::Hello { name, weapon }, None) => match g.world.add_player(&name, weapon) {
                Some(pid) => {
                    g.sockets.push((pid, ws.clone()));
                    let name = g.world.players[pid].name.clone();
                    if !g.roster.contains(&name) && g.roster.len() < 8 {
                        g.roster.push(name);
                    }
                    ws.send_with_bytes(encode_welcome(pid as u8))?;
                    drop(g);
                    self.ensure_loop();
                }
                None => {
                    ws.send_with_bytes(encode_full())?;
                    ws.close(Some(1000), Some("room full"))?;
                }
            },
            (C2S::State { pos, yaw, flags }, Some(p)) => g.world.set_player_state(p, pos, yaw, flags),
            (C2S::Pick(i), Some(p)) => g.world.pick(p, i as usize),
            (C2S::Interact, Some(p)) => g.world.interact(p),
            (C2S::Slam(power), Some(p)) => g.world.slam(p, power),
            (C2S::Reroll, Some(p)) => g.world.reroll(p),
            (C2S::Ping(t), _) => ws.send_with_bytes(encode_pong(t))?,
            (C2S::Start { boss_after, diff }, Some(_)) => {
                if g.world.over {
                    g.submitted = false;
                    g.roster = g.world.players.iter().filter(|p| p.active).map(|p| p.name.clone()).collect();
                }
                g.world.start_with(boss_after as f32, diff);
            }
            _ => {}
        }
        Ok(())
    }

    async fn websocket_close(&self, ws: WebSocket, _code: usize, _reason: String, _clean: bool) -> Result<()> {
        self.drop_socket(&ws);
        Ok(())
    }

    async fn websocket_error(&self, ws: WebSocket, _error: Error) -> Result<()> {
        self.drop_socket(&ws);
        Ok(())
    }
}

// ------------------------------------------------------------------ Leaderboard

#[durable_object]
pub struct Leaderboard {
    state: State,
}

impl DurableObject for Leaderboard {
    fn new(state: State, _env: Env) -> Self {
        Leaderboard { state }
    }

    async fn fetch(&self, mut req: Request) -> Result<Response> {
        let storage = self.state.storage();
        let mut top: Vec<Entry> = storage.get("top").await?.unwrap_or_default();
        if req.method() == Method::Post {
            let mut e: Entry = req.json().await?;
            e.team.truncate(8);
            e.players.truncate(8);
            top.push(e);
            top.sort_by(|a, b| b.score.cmp(&a.score));
            top.truncate(TOP_N);
            storage.put("top", &top).await?;
            return Response::ok("ok");
        }
        Response::from_json(&top)
    }
}
