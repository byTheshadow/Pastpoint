/** 皮下试聊时长。到期未转好友则关窗。 */
export const TRIAL_CHAT_DAYS = 3;

export function trialEndsAt(startedAt: Date = new Date()) {
  const ends = new Date(startedAt);
  ends.setDate(ends.getDate() + TRIAL_CHAT_DAYS);
  return ends.toISOString();
}
