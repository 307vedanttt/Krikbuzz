import type { BallDto, MatchFactContext } from './matchEngine.js';

interface LlmConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

function getLlmConfig(): LlmConfig | null {
  const apiKey = (process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: process.env.LLM_MODEL || 'gpt-4o-mini',
  };
}

async function callLlm(
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 140
): Promise<string | null> {
  const cfg = getLlmConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function buildDeterministicCommentary(ball: BallDto): string {
  const ballLabel = `${ball.over - 1}.${ball.ballInOver}`;
  const zonePhrase = ball.shotZone ? ` through ${ball.shotZone}` : '';
  if (ball.wicket) {
    const kind = ball.wicketType || 'caught';
    const fielder = ball.fielder ? ` (${ball.fielder})` : '';
    return `${ballLabel} WICKET! ${ball.bowler} strikes — ${ball.batter} departs (${kind}${fielder})!`;
  }
  if (ball.extrasType === 'wide') {
    return `${ballLabel} Wide signaled down the leg side by ${ball.bowler}, ${ball.totalRuns} extra added.`;
  }
  if (ball.extrasType === 'noball') {
    return `${ballLabel} No-ball from ${ball.bowler}! ${ball.batter} takes ${ball.runs} off the bat, free hit coming up.`;
  }
  if (ball.extrasType === 'bye' || ball.extrasType === 'legbye') {
    return `${ballLabel} ${ball.extrasType === 'bye' ? 'Byes' : 'Leg-byes'}! ${ball.extras} extra runs stolen off ${ball.bowler}.`;
  }
  if (ball.runs === 6) {
    return `${ballLabel} MAXIMUM! ${ball.batter} launches ${ball.bowler}${zonePhrase} clean over the ropes for SIX!`;
  }
  if (ball.runs === 4) {
    return `${ballLabel} CRACKING FOUR! ${ball.batter} pierces the gap${zonePhrase} off ${ball.bowler}.`;
  }
  if (ball.runs === 0) {
    return `${ballLabel} Tight line from ${ball.bowler}, ${ball.batter} defends solidly for a dot ball.`;
  }
  return `${ballLabel} ${ball.batter} works ${ball.bowler}${zonePhrase} for ${ball.runs} ${
    ball.runs === 1 ? 'run' : 'runs'
  }.`;
}

export async function generateBallCommentary(ball: BallDto): Promise<string> {
  const system =
    'You are a crisp live cricket commentator. Write exactly ONE vivid sentence using ONLY the provided ball data. Do not invent fielders, stadium names, or unprovided stats.';
  const user = JSON.stringify({
    overBall: `${ball.over - 1}.${ball.ballInOver}`,
    innings: ball.innings,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runs,
    extras: ball.extras,
    extrasType: ball.extrasType,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    shotZone: ball.shotZone,
  });

  const llmText = await callLlm(system, user, 70);
  return llmText || buildDeterministicCommentary(ball);
}

const BLOCKED_TERMS_REGEX =
  /\b(fuck|fucking|shit|bitch|asshole|bastard|dick|cunt|slur|idiot|stupid|moron|kill yourself|kys|hate you|scam|spam|http:\/\/|https:\/\/|buy crypto)\b/i;

export async function moderateChatMessage(
  text: string
): Promise<{ allowed: boolean; reason?: string }> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }
  if (trimmed.length > 280) {
    return { allowed: false, reason: 'Message exceeds 280 character limit.' };
  }

  if (BLOCKED_TERMS_REGEX.test(trimmed)) {
    return {
      allowed: false,
      reason: 'Abusive language, harassment, or spam links are blocked in fan chat.',
    };
  }

  const cfg = getLlmConfig();
  if (cfg) {
    const verdict = await callLlm(
      'You are a strict live-sports chat moderator. Reply ONLY with "ALLOW" or "BLOCK: <short reason>" if the message contains profanity, hate speech, harassment, threats, or spam.',
      trimmed,
      30
    );
    if (verdict && verdict.toUpperCase().startsWith('BLOCK')) {
      const reason = verdict.replace(/^BLOCK:\s*/i, '').trim() || 'Flagged by AI moderation.';
      return { allowed: false, reason };
    }
  }

  return { allowed: true };
}

export interface AskResult {
  answer: string;
  groundedFacts: string[];
  source: 'llm' | 'grounded-engine';
}

export async function askMatchQuestion(
  question: string,
  facts: MatchFactContext
): Promise<AskResult> {
  const q = question.trim().toLowerCase();

  if (facts.totalBallsRecorded === 0) {
    return {
      answer:
        "No deliveries have been recorded for this match yet, so I don't have match data to answer that.",
      groundedFacts: [`Match: ${facts.title} (${facts.venue})`, 'Recorded deliveries: 0'],
      source: 'grounded-engine',
    };
  }

  const groundedFacts: string[] = [
    `Match: ${facts.title} · ${facts.format} at ${facts.venue} (Innings ${facts.innings})`,
    `Score: ${facts.runs}/${facts.wickets} in ${facts.overs} overs (CRR ${facts.runRate})`,
    `Recorded deliveries: ${facts.totalBallsRecorded}`,
  ];
  if (facts.target !== null) {
    groundedFacts.push(
      `Target: ${facts.target}${facts.requiredRunRate ? ` (RRR ${facts.requiredRunRate})` : ''}`
    );
  } else if (facts.projectedScore !== null) {
    groundedFacts.push(`Projected Score: ${facts.projectedScore}`);
  }
  if (facts.topScorer) {
    groundedFacts.push(
      `Top scorer: ${facts.topScorer.name} — ${facts.topScorer.runs} runs (${facts.topScorer.balls}b, ${facts.topScorer.fours}x4, ${facts.topScorer.sixes}x6)`
    );
  }
  if (facts.topBowler) {
    groundedFacts.push(
      `Leading bowler: ${facts.topBowler.name} — ${facts.topBowler.wickets} wkts for ${facts.topBowler.runsConceded} runs (Econ ${facts.topBowler.economy})`
    );
  }
  if (facts.currentPartnership) {
    groundedFacts.push(`Current partnership: ${facts.currentPartnership}`);
  }
  groundedFacts.push(`Boundaries: ${facts.totalFours} fours, ${facts.totalSixes} sixes`);
  groundedFacts.push(
    `Win probability: ${facts.winProbability.favorite} (${Math.max(
      facts.winProbability.teamAProb,
      facts.winProbability.teamBProb
    )}%)`
  );

  const knownDomainPattern =
    /(score|run|wicket|over|rate|rrr|projected|partnership|economy|top|scorer|batter|batsman|bowler|wickets|four|six|boundar|last|latest|ball|target|chase|need|status|who|winning|probab|lead|summary|highlight|player|stats|match|venue|ground)/i;
  const unanswerableTopicPattern =
    /(weather|rain|temperature|pitch report|umpire|ticket|price|crowd|attendance|toss|salary|contract|tomorrow|yesterday|ipl auction|wife|age|birth)/i;

  if (unanswerableTopicPattern.test(q) || !knownDomainPattern.test(q)) {
    return {
      answer:
        "I don't have that information in the recorded match data. I can only answer questions backed by stored deliveries, scores, batters, bowlers, partnerships, and overs.",
      groundedFacts,
      source: 'grounded-engine',
    };
  }

  const cfg = getLlmConfig();
  if (cfg) {
    const llmAnswer = await callLlm(
      'You are Krikbuzz Live Analyst. Answer the question using ONLY the JSON facts provided. Never invent or extrapolate any number or name not in the JSON. If the facts do not contain the answer, reply: "I don\'t have that information in the recorded match data."',
      JSON.stringify({ question, facts }),
      140
    );
    if (llmAnswer) {
      return { answer: llmAnswer, groundedFacts, source: 'llm' };
    }
  }

  const answer = buildDeterministicAskAnswer(q, facts);
  return { answer, groundedFacts, source: 'grounded-engine' };
}

function buildDeterministicAskAnswer(q: string, facts: MatchFactContext): string {
  if (/top\s*scorer|most\s*runs|highest\s*scorer|leading\s*run|best\s*bat/.test(q)) {
    if (!facts.topScorer) {
      return "I don't have enough batting records yet to name a top scorer.";
    }
    const b = facts.topScorer;
    return `${b.name} is the top scorer with ${b.runs} runs off ${b.balls} balls (${b.fours} fours, ${b.sixes} sixes, SR ${b.strikeRate}).`;
  }

  if (/wicket|bowler|most\s*wickets|leading\s*wicket|economy/.test(q) && !/how many wickets|score/.test(q)) {
    if (!facts.topBowler) {
      return "I don't have bowling data recorded yet.";
    }
    const w = facts.topBowler;
    return `${w.name} leads the bowling with ${w.wickets} ${
      w.wickets === 1 ? 'wicket' : 'wickets'
    } for ${w.runsConceded} runs in ${w.overs} overs (Economy ${w.economy}).`;
  }

  if (/partnership/.test(q)) {
    return facts.currentPartnership
      ? `The current batting partnership is ${facts.currentPartnership}.`
      : 'No active partnership data is available yet.';
  }

  if (/win|probab|favorite/.test(q)) {
    return `${facts.winProbability.favorite} currently holds a ${Math.max(
      facts.winProbability.teamAProb,
      facts.winProbability.teamBProb
    )}% win probability (${facts.winProbability.summary}).`;
  }

  if (/venue|ground|where/.test(q)) {
    return `${facts.title} is being played at ${facts.venue}.`;
  }

  if (/projected/.test(q)) {
    return facts.projectedScore !== null
      ? `At the current run rate of ${facts.runRate}, the projected innings score is ${facts.projectedScore}.`
      : `Innings 1 is complete; the chase target is ${facts.target}.`;
  }

  if (/six|four|boundar/.test(q)) {
    return `There have been ${facts.totalFours} fours and ${facts.totalSixes} sixes recorded in this innings (${facts.totalBallsRecorded} deliveries).`;
  }

  if (/last\s*ball|latest|recent/.test(q) && facts.lastBallSummary) {
    return `Latest delivery: ${facts.lastBallSummary}`;
  }

  if (/target|need|chase|require|rrr/.test(q)) {
    if (facts.target === null) {
      return `This is Innings 1 (${facts.runs}/${facts.wickets} in ${facts.overs} overs), so no chase target has been set yet.`;
    }
    const needed = Math.max(0, facts.target - facts.runs);
    return `Target is ${facts.target}. ${needed} runs needed from ${facts.ballsRemaining} legal balls remaining (RRR ${
      facts.requiredRunRate ?? '0.00'
    }, current score ${facts.runs}/${facts.wickets}).`;
  }

  const matchedBatter = facts.batters.find((b) => q.includes(b.name.toLowerCase()));
  if (matchedBatter) {
    return `${matchedBatter.name} has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, SR ${matchedBatter.strikeRate}).`;
  }

  const matchedBowler = facts.bowlers.find((b) => q.includes(b.name.toLowerCase()));
  if (matchedBowler) {
    return `${matchedBowler.name} has figures of ${matchedBowler.wickets}/${matchedBowler.runsConceded} in ${matchedBowler.overs} overs (Economy ${matchedBowler.economy}).`;
  }

  if (/score|run\s*rate|over|status|match|who|summary/.test(q)) {
    const parts = [
      `${facts.title}: ${facts.runs}/${facts.wickets} after ${facts.overs} overs (CRR ${facts.runRate}).`,
    ];
    if (facts.target !== null) {
      parts.push(`Chasing ${facts.target} (RRR ${facts.requiredRunRate ?? '0.00'}).`);
    }
    if (facts.topScorer) {
      parts.push(`Top scorer: ${facts.topScorer.name} (${facts.topScorer.runs} off ${facts.topScorer.balls}).`);
    }
    return parts.join(' ');
  }

  return "I don't have that information in the recorded match data.";
}

export async function generateInningsSummary(
  matchTitle: string,
  innings: number,
  runs: number,
  wickets: number,
  overs: string,
  topScorer: { name: string; runs: number; balls: number } | null,
  topBowler: { name: string; wickets: number; runsConceded: number } | null,
  totalSixes: number,
  totalFours: number
): Promise<string[]> {
  const fallback = [
    `Innings ${innings} closed at ${runs}/${wickets} in ${overs} overs for ${matchTitle}.`,
    topScorer
      ? `Batting standout: ${topScorer.name} powered ${topScorer.runs} runs off ${topScorer.balls} balls (${totalFours} fours, ${totalSixes} sixes in the innings).`
      : `Boundary tally reached ${totalFours} fours and ${totalSixes} sixes.`,
    topBowler
      ? `Bowling highlight: ${topBowler.name} finished with ${topBowler.wickets} wickets conceding ${topBowler.runsConceded} runs.`
      : `Bowling unit claimed ${wickets} wickets across the innings.`,
  ];

  const cfg = getLlmConfig();
  if (!cfg) return fallback;

  const llmText = await callLlm(
    'Return exactly 3 concise cricket innings highlight bullet lines (separated by newline, no numbering) using ONLY the JSON facts.',
    JSON.stringify({ matchTitle, innings, runs, wickets, overs, topScorer, topBowler, totalFours, totalSixes }),
    150
  );

  if (!llmText) return fallback;
  const lines = llmText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, 3);

  return lines.length === 3 ? lines : fallback;
}
