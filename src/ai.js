/**
 * Optional zero-dependency AI review pass for quiet-break findings.
 * Works with any OpenAI-compatible Chat Completions endpoint.
 *
 * @param {import('./rules.js').Finding[]} findings
 * @param {{
 *   apiKey?: string,
 *   baseUrl?: string,
 *   model?: string,
 *   fetchFn?: typeof fetch
 * }} [options]
 * @returns {Promise<{ findings: import('./rules.js').Finding[], reviewed: number, skipped: number, warning?: string }>}
 */
export async function reviewFindingsWithAI(findings, options = {}) {
  if (!findings || findings.length === 0) {
    return { findings: [], reviewed: 0, skipped: 0 };
  }

  const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      findings,
      reviewed: 0,
      skipped: findings.length,
      warning: 'OPENAI_API_KEY is not set; skipping AI review pass.',
    };
  }

  const baseUrl = (options.baseUrl ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = options.model ?? process.env.OPENAI_MODEL ?? 'gpt-4.1-mini';
  const fetchFn = options.fetchFn ?? fetch;

  const compactFindings = findings.map((f, index) => ({
    index,
    rule: f.rule,
    severity: f.severity,
    file: f.file,
    line: f.line,
    message: f.message,
    snippet: f.snippet ?? '',
  }));

  const prompt = [
    'You are reviewing static diff findings from quiet-break (a PR silent-regression checker).',
    'For each finding, decide whether it is likely a false positive and give a concise 1-sentence suggested fix (or why it is safe).',
    'Respond ONLY with valid JSON in this exact shape:',
    '{"reviews":[{"index":0,"likelyFalsePositive":false,"note":"...","suggestion":"..."}]}',
    '',
    'Findings:',
    JSON.stringify(compactFindings),
  ].join('\n');

  try {
    const response = await fetchFn(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Return strict JSON only.' },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      return {
        findings,
        reviewed: 0,
        skipped: findings.length,
        warning: `AI review request failed with HTTP ${response.status}; keeping deterministic findings.`,
      };
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      return {
        findings,
        reviewed: 0,
        skipped: findings.length,
        warning: 'AI review returned empty content; keeping deterministic findings.',
      };
    }

    const parsed = JSON.parse(content);
    const reviews = Array.isArray(parsed?.reviews) ? parsed.reviews : [];
    const byIndex = new Map();
    for (const r of reviews) {
      if (typeof r?.index === 'number') {
        byIndex.set(r.index, r);
      }
    }

    let reviewed = 0;
    const enriched = findings.map((f, index) => {
      const review = byIndex.get(index);
      if (!review) return f;
      reviewed += 1;
      return {
        ...f,
        aiNote: typeof review.note === 'string' ? review.note : undefined,
        aiSuggestion: typeof review.suggestion === 'string' ? review.suggestion : undefined,
        likelyFalsePositive: Boolean(review.likelyFalsePositive),
      };
    });

    return {
      findings: enriched,
      reviewed,
      skipped: findings.length - reviewed,
    };
  } catch (err) {
    return {
      findings,
      reviewed: 0,
      skipped: findings.length,
      warning: `AI review error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
