// Ask the engine (demo): a rule-based question box over the engine's results.
import { answer } from '../qa.js';
import { esc } from '../ui.js';

const EXAMPLES = ['Why is AC Supply Lost a root?', 'Children of Backhaul Link Down', 'What caused NR Cell Out of Service?',
  'Score breakdown for AC Supply Lost to Battery Reserve Low', 'Top roots', 'Anomalies in the last 7 days', 'How many Site Unreachable yesterday?'];

export function render(el, db, ctx) {
  el.innerHTML = `
    <div class="view-head"><h2>Ask the engine <span class="pill">demo</span></h2>
      <p>The real tool answered engineers' questions with fixed rules, not a chatbot: match the question to a type, find the alarm it names
      (asking “Did you mean…?” on a near miss), look the answer up, and fill a template with the evidence. The optional local language model was off by default. This demo does the same on the invented data and covers the main question types.</p></div>
    <form class="ask-box" id="f"><input type="text" id="q" placeholder="Ask about an alarm, a root cause or a spike…" aria-label="Question" autocomplete="off"><button class="btn primary">Ask</button></form>
    <div class="examples">${EXAMPLES.map((x) => `<button type="button" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div id="answers" aria-live="polite"></div>`;

  const out = el.querySelector('#answers'), input = el.querySelector('#q');
  const run = (q) => {
    const a = answer(q, db, ctx.validation);
    const ev = a.evidence?.length ? `<div class="table-wrap" style="margin-top:8px"><table><tbody>${a.evidence.map((e) => `<tr><td>${esc(e.label)}</td><td class="num">${esc(e.value)}</td></tr>`).join('')}</tbody></table></div>` : '';
    const dym = a.didYouMean ? `<div class="examples" style="margin:8px 0 0">${a.didYouMean.map((nm) => `<button type="button" data-fix="${esc(nm)}">${esc(nm)}</button>`).join('')}</div>` : '';
    const card = document.createElement('div');
    card.className = 'answer';
    card.dataset.intent = a.intent;
    card.innerHTML = `<span class="intent">${a.intent}</span><div class="q">“${esc(q || '(empty)')}”</div><div>${esc(a.text)}</div>${ev}${dym}`;
    out.prepend(card);
  };
  el.querySelector('#f').addEventListener('submit', (e) => { e.preventDefault(); run(input.value); input.value = ''; });
  el.querySelector('.examples').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) run(b.dataset.q); });
  out.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fix]');
    if (!b) return;
    // Ask the same type of question again, with the suggested alarm name.
    const nm = b.dataset.fix, intent = b.closest('.answer').dataset.intent;
    const again = { WHY_ROOT: `Why is ${nm} a root?`, CHILDREN_OF: `Children of ${nm}`, PARENT_OF: `What caused ${nm}?`,
      SCORE_BREAKDOWN: `Score breakdown for ${nm}`, IS_VALIDATED: `Is ${nm} validated?`, ALARM_STATS: `How many ${nm}?`,
      ANOMALY_STATUS: `Anomalies for ${nm}` }[intent] || `Why is ${nm} a root?`;
    run(again);
  });
  run(EXAMPLES[0]);
}
