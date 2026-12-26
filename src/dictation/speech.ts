export function speakChinese(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return
  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    const voices = window.speechSynthesis.getVoices()
    const singapore = voices.find((voice) => voice.lang.toLowerCase().startsWith('zh-sg'))
    const mainland = voices.find((voice) => voice.lang.toLowerCase().startsWith('zh-cn'))
    utterance.voice = singapore || mainland || null
    utterance.lang = singapore ? 'zh-SG' : 'zh-CN'
    utterance.rate = 0.9
    window.speechSynthesis.speak(utterance)
  } catch {
    // Speech is optional.
  }
}
