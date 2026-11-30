import { host, systemAudio } from './bridge'
import type { Attachment } from './protocol'

export function wav(chunks: Float32Array[], rate: number): File {
  const samples = chunks.reduce((n, chunk) => n + chunk.length, 0)
  const buffer = new ArrayBuffer(44 + samples * 2), view = new DataView(buffer)
  const str = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)) }
  str(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); str(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  str(36, 'data'); view.setUint32(40, samples * 2, true)
  let offset = 44
  for (const chunk of chunks) for (const sample of chunk) { view.setInt16(offset, Math.max(-1, Math.min(1, sample)) * 32767, true); offset += 2 }
  return new File([buffer], 'recording.wav', { type: 'audio/wav' })
}
export async function attachment(file: File): Promise<Attachment> {
  if (file.size > 32 * 1024 * 1024) throw Error('文件不能超过 32 MiB')
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(Error('文件读取失败'))
    reader.readAsDataURL(file)
  })
  return { name: file.name, mimeType: file.type || 'application/octet-stream', data }
}
export async function recordAudio(source: string, onFile: (file: File) => Promise<void>, onError: (error: Error) => void) {
  let stopped = false, media: MediaStream | undefined, context: AudioContext | undefined
  let node: ScriptProcessorNode | undefined, input: MediaStreamAudioSourceNode | undefined
  let native = false, timer: ReturnType<typeof setTimeout> | undefined
  const chunks: Float32Array[] = []
  const ended = (event: MessageEvent) => { if (host.isHostEvent(event) && event.data?.type === 'toolkits-system-audio-ended') void stop() }
  const cleanup = async () => {
    clearTimeout(timer)
    window.removeEventListener('message', ended)
    window.removeEventListener('pagehide', abandon)
    if (node) { node.onaudioprocess = null; node.disconnect() }
    input?.disconnect(); media?.getTracks().forEach(track => track.stop())
    if (context) await context.close().catch(() => {})
  }
  const stop = async () => {
    if (stopped) return
    stopped = true
    await cleanup()
    try {
      if (native) {
        native = false
        const result = await systemAudio('stop')
        if (typeof result.data !== 'string' || !result.data.startsWith('data:audio/')) throw Error('无效的电脑音频数据')
        const blob = await (await fetch(result.data)).blob()
        await onFile(new File([blob], result.name || 'recording.wav', { type: 'audio/wav' }))
      } else await onFile(wav(chunks, context!.sampleRate))
    } catch (error) { onError(error as Error) }
  }
  const abandon = () => {
    stopped = true; void cleanup()
    if (native) { native = false; void systemAudio('stop').catch(() => {}) }
  }
  try {
    if (source === 'system' && window.parent !== window) { await systemAudio('start'); native = true }
    else {
      if (source === 'system' && !navigator.mediaDevices?.getDisplayMedia) throw Error('此浏览器不支持电脑音频，请在 Toolkits 中打开')
      media = source === 'system' ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }) : await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!media.getAudioTracks().length) throw Error('未共享音频，请选择支持音频共享的窗口或标签页')
      context = new AudioContext(); await context.resume()
      input = context.createMediaStreamSource(media); node = context.createScriptProcessor(4096, 1, 1)
      node.onaudioprocess = event => { if (!stopped) chunks.push(new Float32Array(event.inputBuffer.getChannelData(0))) }
      input.connect(node); node.connect(context.destination)
      media.getAudioTracks()[0].addEventListener('ended', () => void stop(), { once: true })
    }
    window.addEventListener('message', ended); window.addEventListener('pagehide', abandon)
    timer = setTimeout(() => void stop(), 300000)
    return { stop, cancel: async () => { abandon() } }
  } catch (error) { await cleanup(); throw error }
}
