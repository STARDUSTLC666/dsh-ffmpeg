import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { buildFfmpegTools, resolveConfig } from '../lib/index.js'

const dir = mkdtempSync(join(tmpdir(), 'dsh-ffmpeg-tools-'))
const input = join(dir, 'video.mp4')
writeFileSync(input, 'x')
const sub = join(dir, 'sub.srt')
writeFileSync(sub, '1')

/** 记录 argv 的假 runner，可编程结果。 */
function makeRunner(results = []) {
  const calls = []
  return {
    calls,
    async run(argv, options) {
      calls.push({ argv: [...argv], timeoutMs: options?.timeoutMs ?? null, signal: options?.signal ?? null })
      const preset = results.shift()
      if (!preset?.exitCode && basename(dirname(argv.at(-1))).startsWith('.dsh-ffmpeg-')) writeFileSync(argv.at(-1), 'encoded')
      return { exitCode: preset?.exitCode ?? 0, signal: preset?.signal ?? null, stdout: preset?.stdout ?? '', stderr: preset?.stderr ?? '' }
    },
  }
}

const cfg = resolveConfig({ timeoutMs: 120000 })

test('构建 11 个工具且名字正确', () => {
  const names = buildFfmpegTools(cfg, makeRunner()).map((t) => t.name).sort()
  assert.deepEqual(names, ['ffmpeg_adjust', 'ffmpeg_concat', 'ffmpeg_cut', 'ffmpeg_encode', 'ffmpeg_extract', 'ffmpeg_frames', 'ffmpeg_gif', 'ffmpeg_health', 'ffmpeg_probe', 'ffmpeg_storyboard', 'ffmpeg_subtitle'])
})

test('每个工具的 parameters 是编译好的 object JSON Schema，输出含 render', () => {
  for (const tool of buildFfmpegTools(cfg, makeRunner())) {
    assert.equal(tool.parameters.type, 'object')
    assert.equal(typeof tool.parameters.properties, 'object')
    assert.equal(tool.output.schema.type, 'object')
    assert.equal(tool.output.schema.additionalProperties, true)
    assert.equal(typeof tool.output.render, 'function')
    assert.equal(typeof tool.execute, 'function')
    assert.deepEqual(JSON.parse(JSON.stringify(tool.parameters)), tool.parameters)
    assert.deepEqual(JSON.parse(JSON.stringify(tool.output.schema)), tool.output.schema)
  }
  const probe = buildFfmpegTools(cfg, makeRunner()).find((tool) => tool.name === 'ffmpeg_probe')
  assert.equal(probe.output.schema.properties.video.oneOf[1].type, 'null')
  assert.equal(probe.output.schema.properties.subtitles.items.properties.language.oneOf[1].type, 'null')
})

const probeJson = JSON.stringify({
  format: { format_name: 'mov,mp4', duration: '3.0', size: '1000', bit_rate: '500000' },
  streams: [{ codec_type: 'video', codec_name: 'h264', width: 640, height: 360, avg_frame_rate: '25/1' }],
})

test('ffmpeg_probe 归一化返回', async () => {
  const runner = makeRunner([{ stdout: probeJson }])
  const probe = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_probe')
  const value = await probe.execute({ input })
  assert.equal(value.ok, true)
  assert.equal(value.formatName, 'mov,mp4')
  assert.equal(value.durationSeconds, 3)
  assert.equal(value.video.width, 640)
  assert.equal(value.video.fps, 25)
  assert.equal(runner.calls[0].argv[0], 'ffprobe')
  assert.ok(runner.calls[0].argv.includes(input))
})

test('ffmpeg_probe 执行失败抛中文错误（含 stderr 尾部）', async () => {
  const runner = makeRunner([{ exitCode: 1, stderr: 'No such file' }])
  const probe = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_probe')
  await assert.rejects(() => probe.execute({ input }), /ffprobe.*失败.*No such file/)
})

test('ffmpeg_cut：end 优先于 duration，默认流拷贝', async () => {
  const runner = makeRunner()
  const cut = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_cut')
  const value = await cut.execute({ input, start: '00:00:01.5', end: 5 })
  assert.equal(value.duration, 3.5)
  assert.equal(value.reencode, false)
  assert.equal(value.output, join(dir, 'video.cut.mp4'))
  assert.ok(runner.calls[0].argv.includes('-c') && runner.calls[0].argv.includes('copy'))
  assert.ok(runner.calls[0].argv.includes('1.500') && runner.calls[0].argv.includes('3.500'))
})

test('ffmpeg_cut：end 不晚于 start 抛错；缺输入抛错', async () => {
  const cut = buildFfmpegTools(cfg, makeRunner()).find((t) => t.name === 'ffmpeg_cut')
  await assert.rejects(() => cut.execute({ input, start: 5, end: 3 }), /end 必须晚于 start/)
  await assert.rejects(() => cut.execute({ input, start: 0 }), /片段时长/)
  await assert.rejects(() => cut.execute({ input: join(dir, 'nope.mp4'), duration: 1 }), /输入文件不存在/)
})

test('ffmpeg_concat 流拷贝：写 list 文件、调用后清理', async () => {
  const second = join(dir, 'part2.mp4')
  writeFileSync(second, 'x')
  const runner = makeRunner()
  const originalRun = runner.run.bind(runner)
  runner.run = async (argv, options) => {
    const listIndex = argv.indexOf('-i') + 1
    const listPath = argv[listIndex]
    assert.ok(existsSync(listPath), 'list 文件在运行时应存在')
    assert.ok(readFileSync(listPath, 'utf8').includes(input.replace(/\\/g, '/')))
    return originalRun(argv, options)
  }
  const concat = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_concat')
  const value = await concat.execute({ inputs: [input, second] })
  assert.equal(value.count, 2)
  assert.ok(runner.calls[0].argv.includes('-f') && runner.calls[0].argv.includes('concat'))
})

test('ffmpeg_concat：少于 2 个输入抛错', async () => {
  const concat = buildFfmpegTools(cfg, makeRunner()).find((t) => t.name === 'ffmpeg_concat')
  await assert.rejects(() => concat.execute({ inputs: [input] }), /至少需要 2 个/)
  await assert.rejects(() => concat.execute({}), /至少需要 2 个/)
})

test('ffmpeg_encode：预设校验与默认值', async () => {
  const runner = makeRunner()
  const encode = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_encode')
  const value = await encode.execute({ input })
  assert.equal(value.preset, 'bilibili-1080p')
  assert.ok(runner.calls[0].argv.includes('6000k'))
  await assert.rejects(() => encode.execute({ input, preset: 'nope' }), /preset 必须是/)
  await assert.rejects(() => encode.execute({ input, crf: 99 }), /crf 必须是/)
  await assert.rejects(() => encode.execute({ input, scale: 'abc' }), /scale 格式/)
})

test('ffmpeg_subtitle：烧录 filter + 缺字幕文件抛错', async () => {
  const runner = makeRunner()
  const subTool = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_subtitle')
  const value = await subTool.execute({ input, subtitle: sub })
  assert.equal(value.mode, 'burn')
  const filter = runner.calls[0].argv[runner.calls[0].argv.indexOf('-vf') + 1]
  assert.ok(filter.startsWith("subtitles='") && filter.endsWith("'") && filter.includes('sub.srt'))
  await assert.rejects(() => subTool.execute({ input, subtitle: join(dir, 'missing.srt') }), /输入文件不存在/)
})

test('ffmpeg_extract：四种模式命名与参数', async () => {
  const runner = makeRunner()
  const extract = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_extract')
  const audio = await extract.execute({ input, what: 'audio' })
  assert.equal(audio.output, join(dir, 'video.audio.m4a'))
  const frame = await extract.execute({ input, what: 'frame' })
  assert.equal(frame.output, join(dir, 'video.frame.png'))
  const frames = await extract.execute({ input, what: 'frames', fps: 2 })
  assert.ok(frames.output.endsWith('video-%03d.png'))
  await assert.rejects(() => extract.execute({ input, what: 'nope' }), /what 必须是/)
})

test('ffmpeg_gif：随机临时目录承载调色板，清理时不碰用户同名文件', async () => {
  const runner = makeRunner()
  let palettePath = ''
  const originalRun = runner.run.bind(runner)
  runner.run = async (argv, options) => {
    if (argv.some((part) => part.includes('palettegen'))) {
      palettePath = argv.at(-1)
      assert.equal(existsSync(dirname(palettePath)), true, '执行期间临时目录应存在')
    }
    return originalRun(argv, options)
  }
  const gif = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_gif')
  const explicitOutput = join(dir, 'safe.gif')
  const userPalette = explicitOutput + '.palette.png'
  writeFileSync(userPalette, 'user-owned')
  const value = await gif.execute({ input, output: explicitOutput, duration: 2, fps: 99, width: 9999 })
  assert.equal(runner.calls.length, 2)
  assert.equal(value.fps, 30)
  assert.equal(value.width, 1280)
  assert.ok(runner.calls[0].argv.some((part) => part.includes('palettegen')))
  assert.ok(runner.calls[1].argv.some((part) => part.includes('paletteuse')))
  assert.notEqual(palettePath, userPalette)
  assert.match(palettePath.replace(/\\/g, '/'), /\/dsh-ffmpeg-gif-[^/]+\/palette\.png$/)
  assert.equal(existsSync(dirname(palettePath)), false, '内部临时目录应在 finally 中清理')
  assert.equal(readFileSync(userPalette, 'utf8'), 'user-owned')
})

test('ffmpeg_gif：第二遍失败也清理随机临时目录', async () => {
  const runner = makeRunner([{ exitCode: 0 }, { exitCode: 1, stderr: 'paletteuse failed' }])
  let palettePath = ''
  const originalRun = runner.run.bind(runner)
  runner.run = async (argv, options) => {
    if (argv.some((part) => part.includes('palettegen'))) palettePath = argv.at(-1)
    return originalRun(argv, options)
  }
  const gif = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_gif')
  await assert.rejects(() => gif.execute({ input, output: join(dir, 'failed.gif'), duration: 1 }), /GIF 合成失败.*paletteuse failed/)
  assert.notEqual(palettePath, '')
  assert.equal(existsSync(dirname(palettePath)), false)
})

test('ffmpeg_extract：frames 显式输出自动补 %03d 与扩展名', async () => {
  const runner = makeRunner()
  const extract = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_extract')
  const plain = await extract.execute({ input, what: 'frames', output: join(dir, 'frames') })
  assert.equal(plain.output, join(dir, 'frames-%03d.png'))
  const ext = await extract.execute({ input, what: 'frames', output: join(dir, 'frames.png') })
  assert.equal(ext.output, join(dir, 'frames-%03d.png'))
  const pattern = await extract.execute({ input, what: 'frames', output: join(dir, 'seq-%04d.png') })
  assert.equal(pattern.output, join(dir, 'seq-%04d.png'))
})

test('超时透传给 runner', async () => {
  const runner = makeRunner()
  const cut = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_cut')
  await cut.execute({ input, duration: 1 })
  assert.equal(runner.calls[0].timeoutMs, 120000)
})

test('工具执行上下文的 AbortSignal 透传给所有前台子进程入口', async () => {
  const controller = new AbortController()
  const exec = { signal: controller.signal }
  const probeRunner = makeRunner([{ stdout: probeJson }])
  const probe = buildFfmpegTools(cfg, probeRunner).find((t) => t.name === 'ffmpeg_probe')
  await probe.execute({ input }, exec)
  assert.equal(probeRunner.calls[0].signal, controller.signal)

  const healthRunner = makeRunner([{ stdout: 'ffmpeg version test' }, { stdout: 'ffprobe version test' }])
  const health = buildFfmpegTools(cfg, healthRunner).find((t) => t.name === 'ffmpeg_health')
  await health.execute({}, exec)
  assert.equal(healthRunner.calls.length, 2)
  assert.ok(healthRunner.calls.every((call) => call.signal === controller.signal))
})

test('ffmpeg_health 不吞掉调用取消错误', async () => {
  const controller = new AbortController()
  const reason = new Error('caller cancelled health check')
  controller.abort(reason)
  const runner = { async run() { throw reason } }
  const health = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_health')
  await assert.rejects(() => health.execute({}, { signal: controller.signal }), /caller cancelled/)
})

test('取消后的工具调用抛取消原因，而不是「退出码 null：无错误输出」', async () => {
  const controller = new AbortController()
  const reason = new Error('caller cancelled cut')
  controller.abort(reason)
  const runner = { async run() { return { exitCode: null, signal: 'SIGTERM', stdout: '', stderr: '' } } }
  const cut = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_cut')
  await assert.rejects(
    () => cut.execute({ input, duration: 1 }, { signal: controller.signal }),
    (error) => {
      assert.match(String(error.message), /caller cancelled cut/)
      assert.doesNotMatch(String(error.message), /退出码 null/)
      return true
    },
  )
})

test('ffmpeg_health 在 signal 已 abort 后不再继续探测', async () => {
  const controller = new AbortController()
  const reason = new Error('caller cancelled before health check')
  controller.abort(reason)
  const calls = []
  const runner = { async run(argv) { calls.push([...argv]); return { exitCode: 0, signal: null, stdout: 'ffmpeg version 6.0', stderr: '' } } }
  const health = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_health')
  await assert.rejects(() => health.execute({}, { signal: controller.signal }), /caller cancelled before health check/)
  assert.equal(calls.length, 0)
})

test('ffmpeg_health 探测途中被取消后不再探测下一个二进制', async () => {
  const controller = new AbortController()
  const reason = new Error('cancelled during ffmpeg check')
  const calls = []
  const runner = {
    async run(argv) {
      calls.push([...argv])
      controller.abort(reason)
      return { exitCode: 0, signal: null, stdout: 'ffmpeg version 6.0', stderr: '' }
    },
  }
  const health = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_health')
  await assert.rejects(() => health.execute({}, { signal: controller.signal }), /cancelled during ffmpeg check/)
  assert.equal(calls.length, 1)
})

test('execute 返回值可 JSON 序列化（无 undefined）', async () => {
  const second = join(dir, 'lossless-second.mp4')
  writeFileSync(second, 'x')
  const values = []

  let runner = makeRunner([{ stdout: probeJson }])
  let tools = buildFfmpegTools(cfg, runner)
  values.push(await tools.find((t) => t.name === 'ffmpeg_probe').execute({ input }))

  runner = makeRunner()
  tools = buildFfmpegTools(cfg, runner)
  values.push(await tools.find((t) => t.name === 'ffmpeg_cut').execute({ input, duration: 1 }))
  values.push(await tools.find((t) => t.name === 'ffmpeg_concat').execute({ inputs: [input, second] }))
  values.push(await tools.find((t) => t.name === 'ffmpeg_encode').execute({ input }))
  values.push(await tools.find((t) => t.name === 'ffmpeg_subtitle').execute({ input, subtitle: sub }))
  values.push(await tools.find((t) => t.name === 'ffmpeg_extract').execute({ input, what: 'audio' }))
  values.push(await tools.find((t) => t.name === 'ffmpeg_gif').execute({ input, duration: 1 }))
  values.push(await tools.find((t) => t.name === 'ffmpeg_frames').execute({ input, outputDir: join(dir, 'lossless-frames') }))

  runner = makeRunner([{ stdout: probeJson }])
  tools = buildFfmpegTools(cfg, runner)
  values.push(await tools.find((t) => t.name === 'ffmpeg_adjust').execute({ input, mute: true }))

  runner = makeRunner([{ stdout: 'ffmpeg version test' }, { stdout: 'ffprobe version test' }])
  tools = buildFfmpegTools(cfg, runner)
  values.push(await tools.find((t) => t.name === 'ffmpeg_health').execute({}))

  for (const value of values) assert.deepEqual(JSON.parse(JSON.stringify(value)), value)
})


test('ffmpeg_extract audio：流拷贝失败自动回退转 AAC', async () => {
  const runner = makeRunner([
    { exitCode: 1, stderr: 'Could not find tag for codec opus in stream #1, codec not currently supported in container' },
    { exitCode: 0 },
  ])
  const extract = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_extract')
  const target = join(dir, 'retry-audio.m4a')
  const value = await extract.execute({ input, what: 'audio', output: target })
  assert.equal(value.output, target)
  assert.equal(runner.calls.length, 2)
  const staged = runner.calls[0].argv.at(-1)
  assert.notEqual(staged, target)
  assert.deepEqual(runner.calls[1].argv, ['ffmpeg', '-y', '-i', input, '-vn', '-c:a', 'aac', staged])
})

test('ffmpeg_concat 重编码：无声输入补静音，保留其他输入的音轨', async () => {
  const second = join(dir, 'no-audio.mp4')
  writeFileSync(second, 'x')
  const calls = []
  const runner = {
    async run(argv) {
      calls.push([...argv])
      if (argv[0] === 'ffprobe') {
        const noAudio = argv[argv.length - 1] === second
        const streams = noAudio
          ? [{ codec_type: 'video', width: 640, height: 360 }]
          : [{ codec_type: 'video', width: 640, height: 360 }, { codec_type: 'audio', codec_name: 'aac' }]
        return { exitCode: 0, signal: null, stdout: JSON.stringify({ streams, format: { duration: '2' } }), stderr: '' }
      }
      return { exitCode: 0, signal: null, stdout: '', stderr: '' }
    },
  }
  const concat = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_concat')
  const value = await concat.execute({ inputs: [input, second], reencode: true })
  assert.equal(value.reencode, true)
  const ffmpegCall = calls.find((argv) => argv[0] === 'ffmpeg')
  assert.ok(ffmpegCall, '应执行 ffmpeg')
  assert.ok(ffmpegCall.some(part => part.includes('concat=n=2:v=1:a=1')))
  assert.ok(ffmpegCall.some(part => part.includes('anullsrc=r=48000:cl=stereo,atrim=duration=2.000')))
})

test('concat rejects invalid canvas/fps before invoking a process', async () => {
  const runner = makeRunner()
  const concat = buildFfmpegTools(cfg, runner).find(t => t.name === 'ffmpeg_concat')
  for (const values of [{ width: 96 }, { width: 95, height: 160 }, { fps: 0 }, { fps: 241 }]) {
    await assert.rejects(concat.execute({ inputs: [input, input], reencode: true, ...values }), /width|height|fps/)
  }
  await assert.rejects(concat.execute({ inputs: [input, input], width: 96, height: 160 }), /reencode=true/)
  assert.equal(runner.calls.length, 0)
})

test('concat rejects missing video and unknown silent duration instead of writing a broken output', async () => {
  const empty = makeRunner([{ stdout: JSON.stringify({ streams: [] }) }])
  await assert.rejects(buildFfmpegTools(cfg, empty).find(t => t.name === 'ffmpeg_concat').execute({ inputs: [input, input], reencode: true }), /有效视频/)
  const streams = [{ codec_type: 'video', width: 640, height: 360 }]
  const unknown = makeRunner([{ stdout: JSON.stringify({ streams: [...streams, { codec_type: 'audio' }] }) }, { stdout: JSON.stringify({ streams }) }])
  await assert.rejects(buildFfmpegTools(cfg, unknown).find(t => t.name === 'ffmpeg_concat').execute({ inputs: [input, input], reencode: true }), /无声片段的时长/)
  assert.equal(unknown.calls.length, 2, 'validation must not invoke ffmpeg')
})

test('ffmpeg_cut：流拷贝实际时长偏差大时返回 actualDuration 并提示关键帧对齐', async () => {
  // 第一次 ffmpeg 剪辑成功，第二次 ffprobe 报出真实时长（关键帧对齐后比请求长）
  const runner = makeRunner([{ exitCode: 0 }, { exitCode: 0, stdout: JSON.stringify({ format: { duration: '5.088' } }) }])
  const cut = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_cut')
  const value = await cut.execute({ input, start: 2, duration: 3 })
  assert.equal(runner.calls.length, 2)
  assert.equal(runner.calls[1].argv[0], 'ffprobe')
  assert.equal(value.actualDuration, 5.088)
  assert.match(value.note, /关键帧对齐.*reencode=true/)
  const text = cut.output.render({}, value).map((p) => p.text)
  assert.deepEqual(text, ['剪辑完成：' + value.output + '（请求 3.000 秒，实际 5.088 秒，流拷贝）\n提示：' + value.note])
})

test('ffmpeg_cut：实际时长与请求一致时不提示；探测失败不影响结果', async () => {
  const consistent = makeRunner([{ exitCode: 0 }, { exitCode: 0, stdout: JSON.stringify({ format: { duration: '3.02' } }) }])
  const cut = buildFfmpegTools(cfg, consistent).find((t) => t.name === 'ffmpeg_cut')
  const value = await cut.execute({ input, start: 2, duration: 3 })
  assert.equal(value.actualDuration, 3.02)
  assert.equal(value.note, null)
  assert.deepEqual(cut.output.render({}, value).map((p) => p.text), ['剪辑完成：' + value.output + '（请求 3.000 秒，实际 3.020 秒，流拷贝）'])
  const broken = makeRunner([{ exitCode: 0 }, { exitCode: 1, stderr: 'ffprobe exploded' }])
  const fallback = await buildFfmpegTools(cfg, broken).find((t) => t.name === 'ffmpeg_cut').execute({ input, start: 2, duration: 3 })
  assert.equal(fallback.actualDuration, null)
  assert.equal(fallback.note, null)
  assert.match(cut.output.render({}, fallback)[0].text, /请求 3\.000 秒，实际时长未测得/)
})

test('ffmpeg_extract subtitle：.srt 等文本容器直接按文本编码转码（单次调用）', async () => {
  const runner = makeRunner()
  const extract = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_extract')
  const value = await extract.execute({ input, what: 'subtitle' })
  assert.equal(value.output, join(dir, 'video.subtitle.srt'))
  assert.equal(runner.calls.length, 1)
  const staged = runner.calls[0].argv.at(-1)
  assert.notEqual(staged, value.output)
  assert.deepEqual(runner.calls[0].argv, ['ffmpeg', '-n', '-i', input, '-map', '0:s:0', '-c:s', 'srt', staged])
  assert.equal(existsSync(dirname(staged)), false)
})

test('ffmpeg_extract subtitle：容器拒绝拷贝时按容器回退编码重试', async () => {
  const runner = makeRunner([
    { exitCode: 1, stderr: '[matroska @ 0x0] Unsupported subtitles codec: mov_text' },
    { exitCode: 0 },
  ])
  const extract = buildFfmpegTools(cfg, runner).find((t) => t.name === 'ffmpeg_extract')
  const output = join(dir, 'zh.mkv')
  await extract.execute({ input, what: 'subtitle', output })
  assert.equal(runner.calls.length, 2)
  const staged = runner.calls[0].argv.at(-1)
  assert.notEqual(staged, output)
  assert.deepEqual(runner.calls[0].argv.slice(-3), ['-c:s', 'copy', staged])
  assert.deepEqual(runner.calls[1].argv, ['ffmpeg', '-y', '-i', input, '-map', '0:s:0', '-c:s', 'srt', staged])
  // .srt 已是直接转码，再报不匹配说明源是位图字幕：不重试、原样抛出
  const bitmap = makeRunner([{ exitCode: 1, stderr: 'Unsupported subtitles codec: pgs' }])
  await assert.rejects(
    () => buildFfmpegTools(cfg, bitmap).find((t) => t.name === 'ffmpeg_extract').execute({ input, what: 'subtitle' }),
    /ffmpeg 提取失败.*Unsupported subtitles codec/,
  )
  assert.equal(bitmap.calls.length, 1)
})

test('ffmpeg_extract：失败不留本次创建的半成品，运行前已存在的文件不动', async () => {
  const output = join(dir, 'partial.m4a')
  // 模拟 ffmpeg -n：目标不存在才创建（随后失败留下空文件），已存在则原样未动
  const leaky = {
    async run(argv) {
      const target = argv.at(-1)
      if (!existsSync(target)) writeFileSync(target, '')
      return { exitCode: 1, signal: null, stdout: '', stderr: 'Invalid data found when processing input' }
    },
  }
  const extract = buildFfmpegTools(cfg, leaky).find((t) => t.name === 'ffmpeg_extract')
  await assert.rejects(() => extract.execute({ input, what: 'audio', output }), /Invalid data/)
  assert.equal(existsSync(output), false, '失败后应清掉本次创建的空文件')
  const preexisting = join(dir, 'keep.m4a')
  writeFileSync(preexisting, 'user data')
  await assert.rejects(() => extract.execute({ input, what: 'audio', output: preexisting }), /Invalid data/)
  assert.equal(readFileSync(preexisting, 'utf8'), 'user data', '运行前已存在的文件不能被删')
})

test('ffmpeg_cut reports a shorter result without attributing it to an earlier keyframe', async () => {
  const runner = makeRunner([{}, { stdout: JSON.stringify({ format: { duration: '9' } }) }])
  const cut = buildFfmpegTools(cfg, runner).find(t => t.name === 'ffmpeg_cut')
  const value = await cut.execute({ input, duration: 15 })
  assert.equal(value.duration, 15)
  assert.equal(value.actualDuration, 9)
  assert.match(cut.output.render({}, value)[0].text, /请求 15\.000 秒，实际 9\.000 秒/)
  assert.match(value.note, /短于请求/)
})

test('failed or cancelled subtitle writes preserve an existing destination, even with overwrite enabled', async () => {
  const output = join(dir, 'existing.mkv')
  writeFileSync(output, 'previous contents')
  for (const cancel of [false, true]) {
    const controller = new AbortController()
    const calls = []
    const runner = { async run(argv) {
      const staged = argv.at(-1)
      calls.push(staged)
      writeFileSync(staged, 'partial')
      if (cancel) controller.abort(new Error('cancelled during extraction'))
      return { exitCode: cancel ? 0 : 1, signal: null, stdout: '', stderr: 'Could not write header: Permission denied' }
    } }
    const tool = buildFfmpegTools(resolveConfig({ overwrite: true }), runner).find(t => t.name === 'ffmpeg_extract')
    await assert.rejects(tool.execute({ input, what: 'subtitle', output }, { signal: controller.signal }), cancel ? /cancelled/ : /Permission denied/)
    assert.equal(calls.length, 1)
    assert.equal(existsSync(dirname(calls[0])), false)
    assert.equal(readFileSync(output, 'utf8'), 'previous contents')
  }
})

test('two parallel subtitle extractions keep both outputs when overwriting is disabled', async () => {
  const output = join(dir, 'parallel.srt')
  const ready = Promise.withResolvers()
  const staged = []
  const runner = { async run(argv) {
    const file = argv.at(-1)
    staged.push(file)
    writeFileSync(file, 'subtitle ' + staged.length)
    if (staged.length === 2) ready.resolve()
    await ready.promise
    return { exitCode: 0, signal: null, stdout: '', stderr: '' }
  } }
  const tool = buildFfmpegTools(resolveConfig({}), runner).find(t => t.name === 'ffmpeg_extract')
  const args = { input, what: 'subtitle', output }
  const files = (await Promise.all([tool.execute(args), tool.execute(args)])).map(v => v.output)
  assert.deepEqual(files.sort(), [output, join(dir, 'parallel_1.srt')].sort())
  assert.deepEqual(files.map(f => readFileSync(f, 'utf8')).sort(), ['subtitle 1','subtitle 2'])
  assert(staged.every(f => !existsSync(dirname(f))))
})

test('cleanup', () => { rmSync(dir, { recursive: true, force: true }) })
