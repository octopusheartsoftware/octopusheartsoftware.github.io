// The run between levels: the bank, each soldier's kit, rewards, losses, retreat and saving.
// No drawing code. DESIGN.md section 7 has the numbers.
(function (root) {
  const C = {};

  // Weapon prices (the pistol is free). The shotgun costs the same as the rifle (review, Dec 11, 2026).
  C.PRICE = { pistol: 0, rifle: 50, shotgun: 50, sniper: 70, armor: 40 };
  C.START_BANK = 150;
  // Pay for each enemy taken down (Michael, Dec 10, 2026): 10 for a Recruit, 15 for a Trooper,
  // and 5 more per armor piece it wore. Paid however the level ends, on every play.
  // Any bought weapon (rifle, shotgun) counts like the rifle.
  C.KILL = { base: 10, rifle: 5, armor: 5 };
  C.killPay = (e) => C.KILL.base + (e.weapon && e.weapon !== 'pistol' ? C.KILL.rifle : 0) + (e.armor || 0) * C.KILL.armor;
  C.MAX_ARMOR = 3;
  C.LEVELS = 7;
  C.SAVE_KEY = 'sss-save';
  C.VERSION = 1;

  const recruit = () => ({ weapon: 'pistol', armor: 0 });

  // A new run: 150 credits and four Recruits (bodies are free; gear costs credits).
  C.newRun = () => ({
    v: C.VERSION, bank: C.START_BANK, roster: [recruit(), recruit(), recruit(), recruit()],
    cleared: {}, bonus: {}, level: 1, inLevel: null,
  });

  // What a soldier's kit is worth (and what selling it all would give back: 100% in the test).
  C.kitValue = (k) => (C.PRICE[k.weapon] || 0) + k.armor * C.PRICE.armor;
  C.atRisk = (run) => run.roster.reduce((s, k) => s + C.kitValue(k), 0);

  // Buying and selling. Each returns true if it happened.
  // Can soldier i switch to this weapon? The old one is sold first, so a swap only needs the difference.
  C.canSet = (run, i, weapon) => C.PRICE[weapon] !== undefined && run.roster[i].weapon !== weapon &&
    run.bank + C.PRICE[run.roster[i].weapon] >= C.PRICE[weapon];
  // A shotgun aims at the nearest enemy by default; other weapons at the easiest shot.
  C.setWeapon = (run, i, weapon) => {
    if (!C.canSet(run, i, weapon)) return false;
    const k = run.roster[i];
    run.bank += C.PRICE[k.weapon] - C.PRICE[weapon];
    if (weapon === 'shotgun' && (!k.aim || k.aim === 'easy')) k.aim = 'near';
    else if (k.weapon === 'shotgun' && k.aim === 'near') k.aim = 'easy';
    k.weapon = weapon;
    return true;
  };
  C.buyRifle = (run, i) => run.roster[i].weapon === 'pistol' && C.setWeapon(run, i, 'rifle');
  C.sellRifle = (run, i) => run.roster[i].weapon === 'rifle' && C.setWeapon(run, i, 'pistol');
  C.buyArmor = (run, i) => {
    const k = run.roster[i];
    if (k.armor >= C.MAX_ARMOR || run.bank < C.PRICE.armor) return false;
    run.bank -= C.PRICE.armor; k.armor++;
    return true;
  };
  C.sellArmor = (run, i) => {
    const k = run.roster[i];
    if (k.armor <= 0) return false;
    run.bank += C.PRICE.armor; k.armor--;
    return true;
  };

  const objective = (data, type) => (data.objectives || []).find((o) => o.type === type) || { reward: 0 };

  // A replay pays three-quarters of the clear reward (was half until v0.21, Michael, Dec 11, 2026:
  // rebuilding a wiped, fully kitted squad took one replay too many).
  // What clearing a level would pay right now, and the bonus on offer for losing nobody.
  C.rewardFor = (run, data) => {
    const first = !run.cleared[data.id];
    const clear = objective(data, 'defeatAll').reward;
    const base = first ? clear : Math.round(clear * (data.replayShare === undefined ? 0.75 : data.replayShare));
    const bonus = run.bonus[data.id] ? 0 : objective(data, 'nobodyLost').reward;
    return { first, base, bonus };
  };

  // The highest level you may play: one past the furthest cleared.
  C.unlocked = (run) => {
    let n = 1;
    while (n < C.LEVELS && run.cleared[n]) n++;
    return n;
  };

  // The end of a level. how: 'won', 'lost', 'flag' (the enemy filled a flag; survivors come home)
  // or 'retreat'. squad: the soldiers in roster order,
  // with health and pos. deploy: the start hexes (for a retreat). enemies: to pay for those down.
  // flags: the level's enemy flags; each one your squad took pays its "pay", however the level ends.
  // Changes the run and returns what happened:
  // {how, earned, base, bonus, kills, killPay, grabs, grabPay, first, rows: [{i, home, kit, lost}]}.
  C.finish = (run, data, how, squad, deploy, enemies, flags) => {
    const onDeploy = (u) => (deploy || []).some((h) => h.c === u.pos.c && h.r === u.pos.r);
    const rows = squad.map((u, i) => {
      const kit = { weapon: run.roster[i].weapon, armor: run.roster[i].armor };
      const home = u.health > 0 && (how !== 'retreat' || onDeploy(u)) && how !== 'lost';
      const lost = home ? 0 : C.kitValue(kit);
      if (!home) run.roster[i] = recruit(); // the fallen's gear is gone; a fresh Recruit takes the place
      return { i, home, kit, lost };
    });
    const down = (enemies || []).filter((e) => e.health <= 0);
    const out = { how, earned: 0, base: 0, bonus: 0, first: false, rows, kills: down.length, killPay: down.reduce((s, e) => s + C.killPay(e), 0) };
    const grabbed = (flags || []).filter((f) => f.taken);
    out.grabs = grabbed.length;
    out.grabPay = grabbed.reduce((s, f) => s + (f.pay || 0), 0);
    if (how === 'won') {
      const r = C.rewardFor(run, data);
      out.first = r.first;
      out.base = r.base;
      if (rows.every((x) => x.home) && r.bonus) { out.bonus = r.bonus; run.bonus[data.id] = true; }
      run.cleared[data.id] = true;
    }
    out.earned = out.base + out.bonus + out.killPay + out.grabPay;
    run.bank += out.earned;
    run.inLevel = null;
    return out;
  };

  // ---------- Saving (on this device only) ----------

  C.save = (store, run) => { try { store.setItem(C.SAVE_KEY, JSON.stringify(run)); } catch (e) { /* storage full or blocked */ } };

  C.load = (store) => {
    try {
      const run = JSON.parse(store.getItem(C.SAVE_KEY));
      if (!run || run.v !== C.VERSION || !Array.isArray(run.roster) || run.roster.length !== 4) return null;
      return run;
    } catch (e) { return null; }
  };

  C.forget = (store) => { try { store.removeItem(C.SAVE_KEY); } catch (e) { /* nothing to do */ } };

  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  else root.Campaign = C;
})(this);
