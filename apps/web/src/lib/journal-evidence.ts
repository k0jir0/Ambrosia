import { dailySymbols, dailyUrl } from "./daily-market";
import { generateLocalReview } from "./review-generator";
import type { ThesisInput, TradeReview } from "./types";

export type JournalChallenge = Pick<TradeReview, "strongestCritique" | "disconfirmingTest">;
type RecordedClose = {
  date: string;
  close: number;
  scan?: { signal: string; volume: number; rsi: number; score: number };
};
export type JournalPacket = TradeReview & {
  observation: RecordedClose | null;
  challengeSaved: boolean;
};

// v1 stores editable text, not a feed response. Only recognize the two Lite
// intake formats when their instrument and dataset both match this packet.
function recordedClose(ticker: string, pointer: string): RecordedClose | null {
  const symbol = ticker.toUpperCase();
  if (!dailySymbols.includes(symbol)) return null;
  const url = dailyUrl(symbol);
  const [origin, context, quote] = pointer.trim().split(" | ");
  function validClose(date: string, price: number) {
    const time = Date.parse(date);
    return Number.isFinite(time) && time <= Date.now() && new Date(time).toISOString().slice(0, 10) === date &&
      Number.isFinite(price) && price > 0;
  }
  if (origin === `Pubmarks: ${url}`) {
    const match = context?.match(/^(\d{4}-\d\d-\d\d) daily close: USD ([\d.]+), volume ([\d.]+); (momentum_up|momentum_down|mean_reversion_up|mean_reversion_down|neutral), RSI ([\d.]+), rule score (\d{1,3})\/100\.(?:; |$)/);
    if (!match) return null;
    const [, date, price, volume, signal, rsi, score] = match;
    if (!validClose(date, Number(price)) || !Number.isFinite(Number(volume)) ||
        !Number.isFinite(Number(rsi)) || Number(rsi) > 100 || Number(score) > 100) return null;
    return { date, close: Number(price), scan: {
      signal: signal.replaceAll("_", " "), volume: Number(volume), rsi: Number(rsi), score: Number(score),
    } };
  }
  if (origin === `market-intelligence:${symbol}`) {
    const match = quote?.match(/^Daily close: USD ([\d.]+) on (\d{4}-\d\d-\d\d); (.+)$/);
    if (match && match[3] === url && validClose(match[2], Number(match[1]))) {
      return { date: match[2], close: Number(match[1]) };
    }
  }
  return null;
}

export function observationLabel(observation: RecordedClose) {
  const stale = Date.now() - Date.parse(observation.date) > 5 * 86400000;
  return `Pubmarks via ${observation.scan ? "Market Scanner" : "Market Intelligence"} | ${observation.date}${stale ? " (stale)" : ""}`;
}

function promptChallenge(review: TradeReview, observation: RecordedClose | null, paired: boolean, premise: string): JournalChallenge {
  const { ticker, timeHorizon, intendedExpression } = review;
  const horizon = timeHorizon === "Unspecified" ? "a predefined review window" : timeHorizon;
  const scan = observation?.scan;
  if (scan && observation && scan.signal !== "neutral") {
    const direction = scan.signal.endsWith("up") ? "above" : "below";
    const alternative = scan.signal.startsWith("momentum")
      ? "A short-lived price move could reverse without a supporting catalyst."
      : "An extreme reading can persist instead of reverting.";
    return {
      strongestCritique: `${ticker}'s ${scan.signal} reading and RSI ${scan.rsi} use the same price history, not two independent sources. ${alternative}`,
      disconfirmingTest: `Test ${scan.signal} over ${horizon}. If ${ticker} fails to close ${direction} the recorded USD ${observation.close} (${observation.date}) for two consecutive sessions, revisit the signal. Check volume against a normal session.`,
    };
  }
  if (paired) {
    return {
      strongestCritique: `${ticker}'s relative move may reflect financing or operating costs rather than mispricing. "${intendedExpression}" could add benchmark or hedge exposure that overwhelms the proposed effect.`,
      disconfirmingTest: `Over ${horizon}, compare ${ticker} with the benchmark at matching closes on both rising and falling days. Challenge the thesis if the expected spread disappears after hedge and transaction costs.`,
    };
  }
  if (review.tradeability.some(item => item.topic === "Borrow")) {
    return {
      strongestCritique: `Even if "${premise}" holds, a recall or higher borrow fees could erase the expected move in ${ticker} before the catalyst.`,
      disconfirmingTest: `Check dated locate availability and fees for ${ticker} across ${horizon}. Reconsider if a locate lapses, fees exceed the expected move, or ${ticker} does not respond to the thesis catalyst.`,
    };
  }
  const gap = observation ? `One close at USD ${observation.close} on ${observation.date} cannot establish a trend.`
    : review.sources[0].sourceType === "missing_source" ? "No supporting source is attached."
    : "The supplied pointer may repeat the expectation rather than independently confirm it.";
  const condition = review.thesis.match(/\b(if|unless|provided that|as long as)\s+([^.!?;\n]{4,120})(?:[.!?;\n]|$)/i);
  if (condition) {
    return {
      strongestCritique: `The ${ticker} case hinges on "${condition[1]} ${condition[2]}". ${gap}`,
      disconfirmingTest: `Within the review window (${horizon}), check whether ${condition[2]} using a separate dated source. Reassess ${ticker} if that condition ${condition[1].toLowerCase() === "unless" ? "occurs" : "fails"}.`,
    };
  }
  return {
    strongestCritique: `A sector-wide move could explain "${premise}" without confirming the case for ${ticker}. ${gap}`,
    disconfirmingTest: `Specify the expected change in ${ticker} and a comparable peer now. Revisit after ${horizon} if the change is absent or the peer shows the same change without the proposed cause.`,
  };
}

export function generateJournalReview(input: ThesisInput, challenge?: JournalChallenge): JournalPacket {
  const review = generateLocalReview(input.sourcePointer.trim() ? input : { ...input, sourcePointer: "" }, 0);
  const { ticker, timeHorizon, intendedExpression, thesis } = review;
  const premise = thesis.length > 140 ? `${thesis.slice(0, 137)}...` : thesis.replace(/[.!?]+$/, "");
  const observation = recordedClose(ticker, input.sourcePointer);
  const description = `${thesis} ${intendedExpression}`;
  const paired = /\b(versus|vs|relative to|hedge[ds]?|pairs?)\b/i.test(description);
  if (!/\b(short(?![- ]term\b)|shorting|borrow\w*)\b/i.test(description)) {
    review.tradeability = review.tradeability.filter(item => item.topic !== "Borrow");
  }
  const claims = review.claims.map(claim => {
    if (claim.kind === "assumption") return { ...claim, text: `Test over ${timeHorizon}: "${premise}"` };
    if (claim.kind === "sourced") return { ...claim, text: observation
      ? `The pointer records a ${ticker} close of USD ${observation.close} on ${observation.date}${observation.scan ? ` with a ${observation.scan.signal} signal` : ""}. It does not establish the cause.`
      : `Check the date and origin of the supplied pointer. Does it support the claim about ${ticker} over ${timeHorizon}?` };
    if (claim.kind === "inference") return { ...claim, text: `Does "${intendedExpression}" isolate the proposed effect, or would ${paired ? "the benchmark or hedge" : "a broader market move"} explain it?` };
    return claim;
  });
  if (paired) {
    review.tradeability.push({ topic: "Hedge", question: `How would you align trading hours, weights and hedge costs for ${ticker} and its benchmark?`, severity: "high" });
    review.validation.dataRequirements.push("Point-in-time constituents, aligned benchmark closes and hedge weights");
  }
  if (observation?.scan) {
    review.validation.dataRequirements.push("Independent catalyst evidence and usual volume for the same instrument");
  }
  if (review.validation.status === "specified") {
    review.validation.protocol = `Define the ${ticker} outcome, comparison and cutoff before checking later observations. Test the stated falsifier on data outside the original window.`;
  }
  return {
    ...review, claims, observation, challengeSaved: Boolean(challenge),
    ...(challenge ?? promptChallenge(review, observation, paired, premise)),
  };
}
