// Время в секундах от первого кадра. Резонанс стола и зала уже записан в дорожках.
const studies = {
  underline: { file: 'sounds/case-underline.wav', at: .72, gain: .5 },
  ink: { file: 'sounds/case-ink.wav', at: .86, gain: .7 },
  glass: { file: 'sounds/case-glass.wav', at: .64, gain: .9 },
}

export type MotionName = 'zero' | 'mid' | 'heavy' | keyof typeof studies
type Cue = { file: string; at: number; gain: number }

export function motionScore(name: MotionName, strikes: number) {
  if (name === 'underline' || name === 'ink' || name === 'glass') {
    return { hush: false, cues: [studies[name]] }
  }
  const cues: Cue[] = [{ file: `sounds/case-${name}.ogg`, at: 0, gain: 1 }]
  // Последний штрих в 2,25 с. Для одного длинного и нескольких коротких
  // движений руки взяты разные записи. Без снятых обвинений перо не звучит.
  if (strikes === 1) cues.push({ file: 'sounds/case-accent.wav', at: 2.25, gain: 1 })
  else {
    const step = strikes === 4 ? .14 : .18
    for (let i = 0; i < strikes; i++) {
      const at = 2.25 - (strikes - i - 1) * step
      cues.push({ file: `sounds/case-stroke-${i % 3 + 1}.wav`, at, gain: 1 })
    }
  }
  return { hush: true, cues }
}
