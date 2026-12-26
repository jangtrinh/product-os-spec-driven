import fs from 'node:fs';
import {canonical, parseJson} from '../lib/config/strict-json.mjs';
import {localPath, sha256, RunnerError} from '../lib/config/path-selection.mjs';
import {auditEvents} from './audit-store.mjs';
import {decisionAuthority, sameScope} from './authority-binding.mjs';

const settlement = 'Stage settled ';
export const settlementReason = (value, detail) => `${settlement}${value}; ${detail}`;

function recordedApproval(root, config, events, {data, relative}) {
  const {model, approval} = data;
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(model.decision ?? '')) return false;
  const saved = `${config.gates.decisions_dir}/${model.decision}.json`;
  if (!fs.existsSync(localPath(root, saved))) return false;
  const decision = parseJson(fs.readFileSync(localPath(root, saved), 'utf8'), saved);
  if (!decision?.scope) return false;
  const event = decisionAuthority(events, {id: model.decision, scope: decision.scope, actor: decision.by, refs: [relative, ...model.receipts]});
  if (event?.after !== sha256(canonical(decision)) || approval.by !== decision.by || approval.at !== decision.at) return false;
  const accepted = data.review.findings.filter(row => row.disposition === 'accepted-minor').map(row => [row.id, row.reason, row.follow_up, row.accepted_by]);
  // A batch decides per AC in its packet scope and cannot accept a Minor; its event names only the stage gates that batch completed.
  if (decision.packet_id) return !accepted.length;
  return decision.default === 'approve' && sameScope(decision.scope, model.scope) && canonical(decision.pins) === canonical(model.candidate)
    && canonical(accepted.sort()) === canonical((decision.overrides ?? []).map(row => [row.id, row.reason, row.follow_up, decision.by]).sort());
}
function recordedSettlement(events, {value, data}) {
  const {definition, scope, receipts} = data.model;
  const last = events.findLast(event => event.type === 'change' && event.reason.startsWith(settlement) && event.refs.includes(definition.id));
  return !!last && last.reason.startsWith(settlementReason(value, '')) && sameScope(last.scope, scope) && receipts.every(id => last.refs.includes(id));
}
// A gate file projects a result. The recorded decision, or the runner's settlement event, is what establishes it.
export function assertRecordedGate(root, config, gate) {
  if (!gate.data.model || !['APPROVED', 'NOT_REQUIRED'].includes(gate.value)) return gate;
  const events = auditEvents(root);
  if (gate.data.model.receipts.length && (gate.value === 'APPROVED' ? recordedApproval(root, config, events, gate) : recordedSettlement(events, gate))) return gate;
  throw new RunnerError(`${gate.relative}: GATE: ${gate.value} has no matching ${gate.value === 'APPROVED' ? `decision in ${config.gates.decisions_dir} and` : 'settlement in'} review/audit.jsonl; restore the file, or delete it and rerun so the PO can decide with tools/run/decide.mjs`);
}
