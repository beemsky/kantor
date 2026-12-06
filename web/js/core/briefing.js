// Delegation at a named spot list (activities.delegating.at): the orchestrator stands at the
// first spot and every agent it briefs walks to one of the others. Pure, so it can be tested.

export const BRIEF_MS = 12_000;

/**
 * meetings: Map<targetId, { boss, until, slot }>, kept between calls.
 * actors: Map<id, { worldId, leaving, agent }>. canMeet(worldId) says whether that world has the spots.
 */
export function updateBriefings(meetings, actors, agents, now, { ms = BRIEF_MS, slots = 1, canMeet }) {
  for (const [id, m] of meetings) {
    const target = actors.get(id);
    const boss = actors.get(m.boss);
    const done = !target || !boss || target.leaving || boss.leaving || (agents[id] || target.agent)?.status === 'done';
    // An expired entry is kept while the boss still points at this agent, so it does not restart.
    if (done || (now >= m.until && (agents[m.boss] || boss.agent)?.target !== id)) meetings.delete(id);
  }
  for (const [bossId, boss] of actors) {
    const agent = agents[bossId] || boss.agent;
    if (agent?.activity !== 'delegating' || !agent.target || boss.leaving || meetings.has(agent.target)) continue;
    const target = actors.get(agent.target);
    if (!target || target.leaving || target.worldId !== boss.worldId || !canMeet(boss.worldId)) continue;
    if ((agents[agent.target] || target.agent)?.status === 'done') continue;
    const used = new Set([...meetings.values()].filter((m) => now < m.until).map((m) => m.slot));
    let slot = 0;
    while (slot < slots - 1 && used.has(slot)) slot++;
    meetings.set(agent.target, { boss: bossId, until: now + ms, slot });
  }
}

/** Where actor `id` belongs in a running briefing: 0 for the orchestrator, 1.. for the others, or null. */
export function briefingSpot(meetings, id, now) {
  const m = meetings.get(id);
  if (m && now < m.until) return 1 + m.slot;
  for (const other of meetings.values()) if (other.boss === id && now < other.until) return 0;
  return null;
}
