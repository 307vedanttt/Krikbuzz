export function spokenSurname(rawName) {
    const cleaned = rawName.replace(/\([^)]*\)/g, '').trim();
    if (!cleaned)
        return 'the batter';
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length <= 1)
        return cleaned;
    const surname = parts[parts.length - 1];
    const prev = parts[parts.length - 2];
    if (surname.length <= 2 && prev && prev.length > 2)
        return prev;
    return surname;
}
export function cleanTextForSpeech(raw) {
    return raw
        .replace(/^\d+\.\d+\s+/g, '')
        .replace(/\b(\d+)\/(\d+)\b/g, '$1 for $2')
        .replace(/\bseq\s*#?\d+\b/gi, '')
        .replace(/\b([A-Z]{1,3})\.\s*/g, '')
        .replace(/\bc\s+([A-Za-z.\s]+?)\s+b\s+([A-Za-z.\s]+)/gi, 'caught by $1 off $2')
        .replace(/\bb\s+([A-Z][A-Za-z.\s]+)/g, 'bowled by $1')
        .replace(/\blbw\b/gi, 'L B W')
        .replace(/\bwkts?\b/gi, 'wickets')
        .replace(/\bov\b/gi, 'overs')
        .replace(/\bCRR\b/g, 'run rate')
        .replace(/\bRRR\b/g, 'required rate')
        .replace(/\*/g, '')
        .replace(/[•|]+/g, ', ')
        .replace(/\s+/g, ' ')
        .trim();
}
function pickVariant(variants, seed) {
    return variants[Math.abs(seed) % variants.length];
}
export function isHighlightBall(ball) {
    return ball.wicket || ball.runs === 4 || ball.runs === 6;
}
/**
 * Produces ONE cohesive, urgent single-commentator broadcast call per delivery
 * (never splitting into two AI voices talking back and forth).
 */
export function buildHumanBallSegments(ball, match, ctx) {
    const batter = spokenSurname(ball.batter);
    const bowler = spokenSurname(ball.bowler);
    const seed = ball.seq * 7 + ball.over * 13 + ball.ballInOver * 3;
    const zone = ball.shotZone ? ` over ${ball.shotZone}` : '';
    const scoreNote = ctx ? ` ${ctx.score} for ${ctx.wickets}!` : '';
    if (ball.bowler === 'ESPNcricinfo RSS' || ball.bowler === 'CricketData API') {
        const cleaned = cleanTextForSpeech(ball.commentary || '');
        return [
            {
                text: cleaned || `Live score update for ${match?.title || 'the match'}.`,
                energy: 'normal',
                pauseAfterMs: 60,
            },
        ];
    }
    if (ball.wicket) {
        const kind = (ball.wicketType || 'caught').toLowerCase();
        const fielder = ball.fielder ? spokenSurname(ball.fielder) : null;
        const victim = ball.dismissedBatter ? spokenSurname(ball.dismissedBatter) : batter;
        if (kind === 'bowled') {
            const line = pickVariant([
                `CLEAN THROUGH THE GATE... TIMBER!! ${bowler} knocks ${victim} over — off stump sent cartwheeling!${scoreNote}`,
                `OH, WHAT A SEED!! ${victim} plays down the wrong line and ${bowler} shatters the furniture!${scoreNote}`,
                `BOWLED HIM!! You miss, I hit — pure pace and execution from ${bowler}!${scoreNote}`,
                `AND THAT'S EXACTLY WHAT THE DOCTOR ORDERED! ${bowler} castles ${victim} — the crowd erupts!${scoreNote}`,
                `Look at the seam position from ${bowler}... caught on the crease and bowled! Textbook trap!${scoreNote}`,
            ], seed);
            return [{ text: line, energy: 'climax', pauseAfterMs: 65 }];
        }
        if (kind === 'lbw') {
            const line = pickVariant([
                `HUGE SHOUT... AND THE FINGER GOES UP!! ${victim} is trapped dead in front by ${bowler}!${scoreNote}`,
                `PLUMB! Back foot stuck on the crease — ${bowler} gets ${victim} right in front of middle stump!${scoreNote}`,
                `BIG APPEAL... YES, HE'S GONE! Umpire raises the finger, ${victim} has to walk!${scoreNote}`,
                `No hesitation from the umpire! ${victim} missed a straight one and paid the ultimate price!${scoreNote}`,
            ], seed);
            return [{ text: line, energy: 'climax', pauseAfterMs: 65 }];
        }
        if (kind === 'run out') {
            const line = pickVariant([
                `MIX-UP IN THE MIDDLE! Direct hit${fielder ? ` from ${fielder}` : ''} — HE'S SHORT! ${victim} is run out!!${scoreNote}`,
                `CHANCE OF A RUN OUT — AND THEY'VE GOT HIM! Sharp work${fielder ? ` by ${fielder}` : ''}, ${victim} has to go!${scoreNote}`,
            ], seed);
            return [{ text: line, energy: 'climax', pauseAfterMs: 80 }];
        }
        if (kind === 'stumped') {
            return [
                {
                    text: `DOWN THE TRACK — MISSES IT! ${fielder || 'The keeper'} whips the bails off in a flash — STUMPED! ${victim} departs!${scoreNote}`,
                    energy: 'climax',
                    pauseAfterMs: 80,
                },
            ];
        }
        const caughtLine = pickVariant([
            `IN THE AIR... AND TAKEN!! ${fielder ? `${fielder} grabs it cleanly — ` : ''}${victim} has to go off ${bowler}!${scoreNote}`,
            `EDGED AND GONE!! ${bowler} strikes! Safe hands${fielder ? ` from ${fielder}` : ''} — what a breakthrough!${scoreNote}`,
            `STRAIGHT DOWN THE FIELDER'S THROAT! ${victim} went hard at ${bowler} and ${fielder ? `${fielder} makes zero mistake` : 'pays the price'}!${scoreNote}`,
            `What are you doing?! Hard yards done, and ${victim} wafts one straight to ${fielder || 'the fielder'}!${scoreNote}`,
            `Bowler set the trap, captain held his nerve... and ${victim} walked right into it! Gone!${scoreNote}`,
            `Hawaai fire — and this time the fielder wins! ${victim} departs!${scoreNote}`,
        ], seed);
        return [{ text: caughtLine, energy: 'climax', pauseAfterMs: 65 }];
    }
    if (ball.extrasType === 'wide') {
        return [
            {
                text: pickVariant([
                    `Straying down leg from ${bowler}, signaled wide.`,
                    `Wayward outside off, ${bowler} will have to re-bowl that one.`,
                ], seed),
                energy: 'normal',
                pauseAfterMs: 40,
            },
        ];
    }
    if (ball.extrasType === 'noball') {
        return [
            {
                text: `NO-BALL! ${bowler} oversteps — free hit coming right up for ${batter}!`,
                energy: 'hype',
                pauseAfterMs: 50,
            },
        ];
    }
    if (ball.extrasType === 'bye' || ball.extrasType === 'legbye') {
        return [
            {
                text: `Off the pad and away — they pinch ${ball.extras === 1 ? 'one' : `${ball.extras}`} extra.`,
                energy: 'normal',
                pauseAfterMs: 40,
            },
        ];
    }
    if (ball.runs === 6) {
        const milestone = ctx?.crossedHundred
            ? ` AND THAT BRINGS UP A SENSATIONAL HUNDRED FOR ${batter.toUpperCase()}!!`
            : ctx?.crossedFifty
                ? ` AND THAT'S A BRILLIANT FIFTY FOR ${batter.toUpperCase()}!!`
                : ctx?.backToBackBoundary
                    ? ` Back-to-back boundaries, total carnage!`
                    : '';
        const chaseTag = ctx?.target && ball.innings === 2
            ? ` Only ${Math.max(0, ctx.target - ctx.score)} needed now!`
            : '';
        const sixLine = pickVariant([
            `HE'S TAKEN THE AERIAL ROUTE... AND INTO THE CROWD!! ${batter} launches ${bowler}${zone} — MASSIVE SIX!!${milestone}${chaseTag}`,
            `${batter} goes down the ground... ${batter} goes OUT of the ground! Absolute magic off ${bowler}!!${milestone}${chaseTag}`,
            `Fielders turned spectators, spectators turned fielders! Ball sails miles into the night sky — SIX!!${milestone}${chaseTag}`,
            `MAGNIFICENT STRIKE! ${batter} frees the arms and deposits ${bowler} deep into the second tier!${milestone}${chaseTag}`,
            `WAIT ON... WAIT ON... GONE ALL THE WAY!! Take a bow, ${batter}! Six huge runs!${milestone}${chaseTag}`,
            `Look, if they keep bowling that length to ${batter}, that's going to happen every time! Out of the park — SIX!!${milestone}${chaseTag}`,
            `Ladies and gentlemen, fasten your seat belts! ${batter} is in the mood — clean over the ropes!${milestone}${chaseTag}`,
        ], seed);
        return [{ text: sixLine, energy: 'climax', pauseAfterMs: 65 }];
    }
    if (ball.runs === 4) {
        const milestone = ctx?.crossedHundred
            ? ` Brings up a superb HUNDRED for ${batter}!`
            : ctx?.crossedFifty
                ? ` And that's a sparkling FIFTY for ${batter}!`
                : ctx?.backToBackBoundary
                    ? ` Two in a row!`
                    : '';
        const fourLine = pickVariant([
            `THAT WENT LIKE A TRACER BULLET!! ${batter} leans into it${zone} — races to the fence for FOUR!${milestone}`,
            `Six and four seems to be the new binary code for ${batter}! Pure surgical timing — four more!${milestone}`,
            `WIDTH AND PUNISHED! ${batter} flashes hard — beats the sweeper all day for four!${milestone}`,
            `Cut away! Cut away for four! What a shot, what presence from ${batter}!${milestone}`,
            `Look at that front-foot stride — positive intent, threads the gap off ${bowler} for FOUR!${milestone}`,
            `No point chasing that! Just clap your hands — ${batter} caresses it to the rope!${milestone}`,
        ], seed);
        return [{ text: fourLine, energy: 'hype', pauseAfterMs: 50 }];
    }
    // Crisp fast-paced radio commentary for routine balls
    let baseLine;
    if (ball.runs === 0) {
        baseLine = pickVariant([
            `Good length from ${bowler}, ${batter} punches straight to cover — no run.`,
            `Zip past the outside edge! ${bowler} asking serious questions right now!`,
            `Solid defense right behind the line, calm batting from ${batter}.`,
            `Slower one fools ${batter} a touch — smart change of pace from ${bowler}.`,
            `Driven firm, straight to the ring fielder — keeps the scoreboard quiet.`,
            `Watch closely — a wicket could be right around the corner after this build-up!`,
            ctx?.dotStreak && ctx.dotStreak >= 3
                ? `Another dot! That's ${ctx.dotStreak} in a row — ${bowler} has ${batter} completely tied down!`
                : `Tucked gently toward square leg, no single.`,
        ], seed);
    }
    else if (ball.runs === 1) {
        baseLine = pickVariant([
            `Tapped into the leg side, ${batter} darts through for a quick single.`,
            `Soft hands, drops it and pinches one.`,
            `Steered down to deep point for an easy single.`,
            `Works it off the pads, rotates strike cleanly.`,
            `Pushed into the gap off ${bowler}, comfortable one.`,
        ], seed);
    }
    else {
        baseLine = pickVariant([
            `Great hustle! ${batter} finds space in the deep and races back for ${ball.runs}!`,
            `Placed wide of the sweeper off ${bowler}, crisp ${ball.runs} runs taken.`,
        ], seed);
    }
    if (ctx?.endOfOver && ctx.oversPlayedLabel) {
        const chaseBit = ctx.target && ball.innings === 2
            ? ` Need ${Math.max(0, ctx.target - ctx.score)} to win.`
            : '';
        baseLine += ` End of over ${ctx.oversPlayedLabel}: ${ctx.score} for ${ctx.wickets}.${chaseBit}`;
    }
    return [{ text: baseLine, energy: 'normal', pauseAfterMs: 40 }];
}
export function buildHumanMatchIntro(match, mode = 'live') {
    const battingTeam = match.innings === 1 ? match.teamA : match.teamB;
    const bowlingTeam = match.innings === 1 ? match.teamB : match.teamA;
    if (mode === 'highlights') {
        return [
            {
                text: `Welcome to ${match.venue} for match highlights — ${match.teamA} taking on ${match.teamB}! Every boundary and every wicket, coming right up!`,
                energy: 'hype',
                pauseAfterMs: 80,
            },
        ];
    }
    if (mode === 'full') {
        return [
            {
                text: `Live from ${match.venue} — ${match.teamA} batting first against ${match.teamB}. Players are ready, here comes the opening delivery!`,
                energy: 'hype',
                pauseAfterMs: 80,
            },
        ];
    }
    if (match.status === 'completed') {
        return [
            {
                text: `${match.title} at ${match.venue} — final verdict: ${cleanTextForSpeech(match.outcomeText || 'Match completed.')}`,
                energy: 'calm',
                pauseAfterMs: 80,
            },
        ];
    }
    if (match.status === 'upcoming') {
        return [
            {
                text: `Live at ${match.venue} for ${match.title}. Toss coming up shortly.`,
                energy: 'calm',
            },
        ];
    }
    const chaseNote = match.innings === 2 && match.target !== null
        ? ` Chasing ${match.target}!`
        : '';
    return [
        {
            text: `Live action from ${match.venue}! ${battingTeam} are ${match.runs} for ${match.wickets}${match.overs !== 'Live' ? ` after ${match.overs} overs` : ''} against ${bowlingTeam}.${chaseNote}`,
            energy: 'hype',
            pauseAfterMs: 70,
        },
    ];
}
export function buildBroadcastQueue(allBalls, match, mode, startFromSeq) {
    const chronological = [...allBalls].sort((a, b) => a.seq - b.seq);
    const cues = [];
    if (!startFromSeq && match) {
        cues.push({
            id: `intro-${mode}`,
            ballSeq: null,
            innings: 1,
            overLabel: 'Kickoff',
            outcomeTag: 'INTRO',
            segments: buildHumanMatchIntro(match, mode),
        });
    }
    let curInnings = 1;
    let score = 0;
    let wickets = 0;
    let legalCount = 0;
    let inn1FinalScore = 0;
    let inn1FinalWickets = 0;
    let prevBoundaryInInn = false;
    let dotStreak = 0;
    const batterStats = new Map();
    const lastSeqPerOver = new Map();
    for (const b of chronological) {
        lastSeqPerOver.set(`${b.innings}-${b.over}`, b.seq);
    }
    let insertedBreak = false;
    for (const b of chronological) {
        if (b.innings !== curInnings) {
            inn1FinalScore = score;
            inn1FinalWickets = wickets;
            curInnings = b.innings;
            score = 0;
            wickets = 0;
            legalCount = 0;
            prevBoundaryInInn = false;
            dotStreak = 0;
            batterStats.clear();
            if (!insertedBreak && (!startFromSeq || b.seq >= startFromSeq)) {
                insertedBreak = true;
                const chaseTarget = inn1FinalScore + 1;
                cues.push({
                    id: 'innings-break',
                    ballSeq: null,
                    innings: 2,
                    overLabel: 'Innings Break',
                    outcomeTag: 'BREAK',
                    segments: [
                        {
                            text: `Innings break! ${match?.teamA || 'Team A'} finish on ${inn1FinalScore} for ${inn1FinalWickets} — leaving ${match?.teamB || 'the chasing side'} a target of ${chaseTarget}! Here comes the chase!`,
                            energy: 'hype',
                            pauseAfterMs: 90,
                        },
                    ],
                });
            }
        }
        score += b.totalRuns;
        if (b.wicket)
            wickets += 1;
        if (b.legalBall)
            legalCount += 1;
        const prevB = batterStats.get(b.batter) || { runs: 0, balls: 0 };
        const nextRuns = prevB.runs + b.runs;
        const nextBalls = prevB.balls + (b.extrasType === 'wide' ? 0 : 1);
        batterStats.set(b.batter, { runs: nextRuns, balls: nextBalls });
        const crossedFifty = prevB.runs < 50 && nextRuns >= 50;
        const crossedHundred = prevB.runs < 100 && nextRuns >= 100;
        const isBoundary = b.runs === 4 || b.runs === 6;
        const backToBackBoundary = isBoundary && prevBoundaryInInn;
        prevBoundaryInInn = isBoundary;
        dotStreak = !b.wicket && b.totalRuns === 0 ? dotStreak + 1 : 0;
        const isOverEnd = lastSeqPerOver.get(`${b.innings}-${b.over}`) === b.seq;
        const include = mode === 'full' || isHighlightBall(b);
        if (include && (!startFromSeq || b.seq >= startFromSeq)) {
            const target = b.innings === 2
                ? match?.target ?? (inn1FinalScore > 0 ? inn1FinalScore + 1 : null)
                : null;
            const ctx = {
                score,
                wickets,
                batterRunsAfter: nextRuns,
                batterBallsAfter: nextBalls,
                crossedFifty,
                crossedHundred,
                backToBackBoundary,
                dotStreak,
                endOfOver: mode === 'full' && isOverEnd && !b.wicket,
                oversPlayedLabel: `${Math.floor(legalCount / 6)}`,
                target,
            };
            const outcomeTag = b.wicket
                ? 'W'
                : b.runs === 6
                    ? '6'
                    : b.runs === 4
                        ? '4'
                        : b.extrasType === 'wide'
                            ? 'WD'
                            : b.extrasType === 'noball'
                                ? 'NB'
                                : String(b.runs);
            cues.push({
                id: `ball-${b.seq}`,
                ballSeq: b.seq,
                innings: b.innings,
                overLabel: `Inn ${b.innings} · ${b.over - 1}.${b.ballInOver}`,
                outcomeTag,
                segments: buildHumanBallSegments(b, match, ctx),
            });
        }
    }
    if (match?.status === 'completed' && match.outcomeText) {
        cues.push({
            id: 'match-result',
            ballSeq: null,
            innings: curInnings,
            overLabel: 'Final Result',
            outcomeTag: 'RESULT',
            segments: [
                {
                    text: `AND THAT SEALS IT!! ${cleanTextForSpeech(match.outcomeText)}!! What a finish at ${match.venue}!`,
                    energy: 'climax',
                    pauseAfterMs: 120,
                },
            ],
        });
    }
    return cues;
}
