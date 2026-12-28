export const QUICK_REACTIONS = [
  { emoji: "👍", label: "Thumbs up" },
  { emoji: "❤️", label: "Love" },
  { emoji: "😂", label: "Laugh" },
  { emoji: "👏", label: "Applaud" },
  { emoji: "🎉", label: "Celebrate" },
  { emoji: "🔥", label: "Fire" },
  { emoji: "😮", label: "Wow" },
  { emoji: "💯", label: "100%" },
] as const;

export const MESSAGE_REACTIONS = ["👍", "❤️", "😂", "🎉", "🔥", "👀"] as const;

export interface EmojiCategory {
  id: string;
  label: string;
  icon: string;
  emojis: Array<{ char: string; name: string }>;
}

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: "smileys",
    label: "Smileys",
    icon: "😊",
    emojis: [
      { char: "😀", name: "grinning smile happy" },
      { char: "😊", name: "blush warm smile" },
      { char: "😂", name: "laugh joy tears" },
      { char: "🤣", name: "rofl laugh hard" },
      { char: "😍", name: "love heart eyes" },
      { char: "🥰", name: "adore hearts" },
      { char: "😎", name: "cool sunglasses" },
      { char: "🤩", name: "star struck excited" },
      { char: "🤔", name: "thinking hmm" },
      { char: "😮", name: "wow surprised" },
      { char: "🥳", name: "party celebrate" },
      { char: "😌", name: "relieved calm" },
      { char: "😉", name: "wink playful" },
      { char: "😅", name: "sweat smile nervous" },
      { char: "🙌", name: "praise hooray" },
      { char: "🙏", name: "thanks please folded" },
      { char: "🥲", name: "happy tear" },
      { char: "😴", name: "sleepy tired" },
      { char: "🤯", name: "mind blown" },
      { char: "😇", name: "angel innocent" },
    ],
  },
  {
    id: "gestures",
    label: "Hands",
    icon: "👋",
    emojis: [
      { char: "👋", name: "wave hello hi bye" },
      { char: "👍", name: "thumbs up yes agree" },
      { char: "👎", name: "thumbs down no" },
      { char: "👏", name: "clap applaud bravo" },
      { char: "✋", name: "raise hand stop" },
      { char: "🤝", name: "handshake deal agree" },
      { char: "👌", name: "ok perfect nice" },
      { char: "✌️", name: "peace victory two" },
      { char: "🤞", name: "fingers crossed luck" },
      { char: "🫶", name: "heart hands love" },
      { char: "💪", name: "strong muscle power" },
      { char: "👀", name: "eyes looking watch" },
      { char: "☝️", name: "point up idea" },
      { char: "🫡", name: "salute yes sir" },
      { char: "🤙", name: "call me shaka" },
      { char: "✍️", name: "writing notes" },
    ],
  },
  {
    id: "celebrate",
    label: "Vibes",
    icon: "🎉",
    emojis: [
      { char: "🎉", name: "party popper celebrate" },
      { char: "🎊", name: "confetti ball" },
      { char: "🔥", name: "fire hot awesome" },
      { char: "✨", name: "sparkles magic shine" },
      { char: "🚀", name: "rocket launch ship" },
      { char: "💯", name: "hundred perfect score" },
      { char: "❤️", name: "red heart love" },
      { char: "💚", name: "green heart" },
      { char: "💛", name: "yellow heart" },
      { char: "🌟", name: "glowing star" },
      { char: "⭐", name: "star favorite" },
      { char: "🏆", name: "trophy win award" },
      { char: "🎯", name: "target goal bullseye" },
      { char: "💎", name: "gem diamond" },
      { char: "⚡", name: "lightning fast energy" },
      { char: "🌈", name: "rainbow" },
    ],
  },
  {
    id: "work",
    label: "Work",
    icon: "💻",
    emojis: [
      { char: "💻", name: "laptop code work" },
      { char: "📊", name: "chart analytics data" },
      { char: "📈", name: "growth up trending" },
      { char: "📝", name: "memo notes document" },
      { char: "📌", name: "pin important" },
      { char: "📅", name: "calendar schedule" },
      { char: "⏰", name: "clock time alarm" },
      { char: "✅", name: "check done complete" },
      { char: "❌", name: "cross cancel no" },
      { char: "⚠️", name: "warning alert" },
      { char: "💡", name: "idea lightbulb" },
      { char: "🔗", name: "link url share" },
      { char: "📎", name: "paperclip attach" },
      { char: "☕", name: "coffee break" },
      { char: "🎧", name: "headphones audio" },
      { char: "🎙️", name: "microphone speak" },
    ],
  },
];

export function isEmojiOnly(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 16) return false;
  const withoutEmoji = trimmed.replace(
    /[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\s]/gu,
    ""
  );
  return withoutEmoji.length === 0;
}
