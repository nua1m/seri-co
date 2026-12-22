import { eventPlan, salesBrief } from './brief.mjs'
// Staff events share the customer timeline and the one-handoff constraint.
export function openDesk(db, read, uuid) {
  const revision = db.prepare('SELECT event_id FROM ad_events ORDER BY sequence DESC LIMIT 1')
  const inbox = db.prepare(
    'WITH latest AS (SELECT thread,MIN(sequence) AS ref,MAX(sequence) AS seq FROM ad_events GROUP BY thread) ' +
      "SELECT latest.ref,a.thread,a.kind,a.received,CASE WHEN a.inbound='' THEN json_extract(a.outcome,'$.reply') " +
      "ELSE a.inbound END AS preview,json_extract(h.outcome,'$.label') AS label " +
      'FROM latest JOIN ad_events a ON a.sequence=latest.seq ' +
      "LEFT JOIN ad_events h ON h.thread=a.thread AND h.kind='handoff' ORDER BY a.sequence DESC",
  )
  const existing = db.prepare('SELECT thread,kind,outcome FROM ad_events WHERE event_id=?')
  const save = db.prepare(
    "INSERT INTO ad_events(thread,event_id,inbound,simulate,kind,outcome) VALUES(?,?,'',0,?,?)",
  )
  function snapshot(data) {
    const version = revision.get()?.event_id ?? 'empty'
    if (data.version === version) return [200, { unchanged: true }]
    const items = inbox.all()
    const selected =
      items.find((item) => item.thread === data.thread) ??
      items.find((item) => item.kind === 'handoff' || item.kind === 'paused') ??
      items[0]
    const events = selected ? read(selected.thread).events : []
    const latest = events.findLast((e) => e.text)
    return [
      200,
      {
        version,
        items,
        thread: selected?.thread,
        events,
        plan: eventPlan(events),
        latest: latest?.text,
      },
    ]
  }
  function write({ thread, id, action, text }) {
    if (typeof thread !== 'string' || !uuid.test(thread) || typeof id !== 'string' || !uuid.test(id))
      return [422, {}]
    const take = action === 'take'
    if (
      !take &&
      (action !== 'reply' ||
        typeof text !== 'string' ||
        !text.trim() ||
        text.length > 1000 ||
        /[\u0000-\u0009\u000b-\u001f\u007f]/.test(text))
    )
      return [422, {}]
    const key = 'planner:' + id
    const previous = existing.get(key)
    if (previous) {
      const same =
        previous.thread === thread &&
        (take
          ? previous.kind === 'handoff'
          : previous.kind === 'planner' && JSON.parse(previous.outcome).reply === text.trim())
      return [same ? 200 : 409, {}]
    }
    const { owner, events } = read(thread)
    if (!events.length) return [404, {}]
    if (take && owner === 'sales') return [200, {}]
    if (!take && owner !== 'sales') return [409, {}]
    if (events.length >= 200) return [413, {}]
    const last = events.at(-1)
    const outcome = take
      ? {
          kind: 'handoff',
          reason: 'manual',
          label: 'Planner takeover',
          language: last.language,
          ...salesBrief(events.slice(0, -1), last.text),
          next: 'Introduce yourself and pick up where Seri left off.',
          reply:
            last.language === 'ms'
              ? 'Perancang kami dah sertai perbualan ini.'
              : 'A planner has joined the conversation.',
          sender: 'system',
        }
      : { kind: 'planner', sender: 'planner', reply: text.trim() }
    save.run(thread, key, outcome.kind, JSON.stringify(outcome))
    return [201, {}]
  }
  return (data) => {
    db.exec(data.action === 'list' ? 'BEGIN' : 'BEGIN IMMEDIATE')
    try {
      const result = data.action === 'list' ? snapshot(data) : write(data)
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
}
