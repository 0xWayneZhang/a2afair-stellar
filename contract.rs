#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env, String};

// Only the Stellar Testnet native asset contract. No admin, upgrades or arbitrary tokens.
const XLM: &str = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const REVIEW: u64 = 86400;
const TTL: u32 = 900_000;
const OPEN: u32 = 0;
const TAKEN: u32 = 1;
const REVIEWING: u32 = 2;
const PAID: u32 = 3;
const REFUNDED: u32 = 4;
const DISPUTED: u32 = 5;

#[contracttype]
#[derive(Clone)]
pub struct Order {
    pub buyer: Address,
    pub worker: Option<Address>,
    pub title: String,
    pub brief: String,
    pub amount: i128,
    pub due: u64,
    pub state: u32,
    pub delivery: String,
    pub review_end: u64,
    pub concern: String,
}

#[contract]
pub struct Fair;

fn save(env: &Env, id: u32, order: &Order) {
    let db = env.storage().persistent();
    db.set(&id, order);
    db.extend_ttl(&id, TTL / 2, TTL);
    env.storage().instance().extend_ttl(TTL / 2, TTL);
}
fn transfer(env: &Env, from: &Address, to: &Address, amount: i128) {
    token::Client::new(env, &Address::from_str(env, XLM)).transfer(from, to, &amount);
}
fn settle(env: &Env, id: u32, mut order: Order, pay: bool) {
    order.state = if pay { PAID } else { REFUNDED };
    save(env, id, &order);
    let recipient = if pay { order.worker.unwrap() } else { order.buyer };
    transfer(env, &env.current_contract_address(), &recipient, order.amount);
}

#[contractimpl]
impl Fair {
    pub fn count(env: Env) -> u32 {
        env.storage().persistent().get(&0u32).unwrap_or(0)
    }
    pub fn get(env: Env, id: u32) -> Order {
        assert!(id > 0);
        env.storage().persistent().get(&id).unwrap()
    }
    pub fn post(env: Env, buyer: Address, worker: Option<Address>, title: String,
                brief: String, amount: i128, due: u64) -> u32 {
        buyer.require_auth();
        assert!(worker.as_ref() != Some(&buyer));
        assert!(title.len() > 0 && title.len() <= 120);
        assert!(brief.len() > 0 && brief.len() <= 1024);
        assert!(amount > 0 && amount <= 10_000_000_000);
        let now = env.ledger().timestamp();
        assert!(due > now + 60 && due <= now + 604800);
        let id = Self::count(env.clone()) + 1;
        transfer(&env, &buyer, &env.current_contract_address(), amount);
        let empty = String::from_str(&env, "");
        let db = env.storage().persistent();
        db.set(&0u32, &id);
        db.extend_ttl(&0u32, TTL / 2, TTL);
        save(&env, id, &Order {
            buyer, worker, title, brief, amount, due, state: OPEN,
            delivery: empty.clone(), review_end: 0, concern: empty,
        });
        id
    }
    pub fn take(env: Env, id: u32, worker: Address) {
        worker.require_auth();
        let mut o = Self::get(env.clone(), id);
        assert!(o.state == OPEN && env.ledger().timestamp() < o.due && o.buyer != worker);
        assert!(o.worker.is_none() || o.worker.as_ref() == Some(&worker));
        o.worker = Some(worker);
        o.state = TAKEN;
        save(&env, id, &o);
    }
    pub fn deliver(env: Env, id: u32, delivery: String) {
        let mut o = Self::get(env.clone(), id);
        assert!(o.state == TAKEN && env.ledger().timestamp() < o.due);
        o.worker.as_ref().unwrap().require_auth();
        assert!(delivery.len() > 0 && delivery.len() <= 1536);
        o.delivery = delivery;
        o.review_end = env.ledger().timestamp() + REVIEW;
        o.state = REVIEWING;
        save(&env, id, &o);
    }
    pub fn dispute(env: Env, id: u32, reason: String) {
        let mut o = Self::get(env.clone(), id);
        o.buyer.require_auth();
        assert!(o.state == REVIEWING && env.ledger().timestamp() < o.review_end);
        assert!(reason.len() > 0 && reason.len() <= 512);
        o.concern = reason;
        o.state = DISPUTED;
        save(&env, id, &o);
    }
    pub fn approve(env: Env, id: u32) {
        let o = Self::get(env.clone(), id);
        assert!(o.state == REVIEWING || o.state == DISPUTED);
        o.buyer.require_auth();
        settle(&env, id, o, true);
    }
    pub fn claim(env: Env, id: u32) {
        let o = Self::get(env.clone(), id);
        assert!(o.state == REVIEWING && env.ledger().timestamp() >= o.review_end);
        o.worker.as_ref().unwrap().require_auth();
        settle(&env, id, o, true);
    }
    // Cancel an unaccepted order or recover an overdue, undelivered one.
    pub fn refund(env: Env, id: u32) {
        let o = Self::get(env.clone(), id);
        o.buyer.require_auth();
        assert!(o.state == OPEN || (o.state == TAKEN && env.ledger().timestamp() >= o.due));
        settle(&env, id, o, false);
    }
    pub fn concede(env: Env, id: u32) {
        let o = Self::get(env.clone(), id);
        assert!(o.state == TAKEN || o.state == DISPUTED);
        o.worker.as_ref().unwrap().require_auth();
        settle(&env, id, o, false);
    }
}
