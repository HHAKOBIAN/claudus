// Builds the program that turns the sound of a video into text: whisper-cli of whisper.cpp, as one file that needs
// nothing else. It goes into the app, so nobody has to install it. The language model is not in here: that is up to 1.1 GB,
// and the app gets it once the person wants it.
// node scripts/speech.mjs [arm64|x64|all]   Without a name, for this computer. all: for every installer of this system.
// node scripts/speech.mjs model            A small language model for the tests.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Version 1.9.6. A commit has a checksum of all its files as its name, so this can't change unnoticed.
const COMMIT = '96ec4d9823e9d0211944172da35f9f29134af990'
const root = fileURLToPath(new URL('..', import.meta.url))
const own = readFileSync(fileURLToPath(import.meta.url), 'utf8')
const mac = process.platform === 'darwin'
const win = process.platform === 'win32'
const work = join(root, 'node_modules', '.speech')
const src = join(work, 'src')
const run = (file, args, cwd = root) => execFileSync(file, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] })

// Its threads wait for each other without ever letting go of the processor. When other programs need all of it, or when it
// has fewer cores than there are threads, it hardly gets anywhere. With this, they sleep while they wait.
const CHANGES = [
  ['ggml/src/ggml-cpu/ggml-cpu.c', `        atomic_fetch_add_explicit(&tp->n_barrier_passed, 1, memory_order_seq_cst);
        return;`, `        atomic_fetch_add_explicit(&tp->n_barrier_passed, 1, memory_order_seq_cst);
        ggml_mutex_lock(&tp->mutex);
        ggml_mutex_unlock(&tp->mutex);
        ggml_cond_broadcast(&tp->cond);
        return;`],
  ['ggml/src/ggml-cpu/ggml-cpu.c', `    while (atomic_load_explicit(&tp->n_barrier_passed, memory_order_relaxed) == n_passed) {
        ggml_thread_cpu_relax();
    }`, `    for (int i = 0; i < 2000 && atomic_load_explicit(&tp->n_barrier_passed, memory_order_relaxed) == n_passed; i++) {
        ggml_thread_cpu_relax();
    }
    if (atomic_load_explicit(&tp->n_barrier_passed, memory_order_relaxed) == n_passed) {
        ggml_mutex_lock_shared(&tp->mutex);
        while (atomic_load_explicit(&tp->n_barrier_passed, memory_order_relaxed) == n_passed) {
            ggml_cond_wait(&tp->cond, &tp->mutex);
        }
        ggml_mutex_unlock_shared(&tp->mutex);
    }`],
  // Finding out where someone speaks is so little work that four threads mostly wait. This many are used whatever -t says.
  ['src/whisper.cpp', `vad_ctx_params = whisper_vad_default_context_params();
`, `vad_ctx_params = whisper_vad_default_context_params();
        vad_ctx_params.n_threads = 1;
`]
]

function source() {
  if (!existsSync(join(src, 'CMakeLists.txt')) || !existsSync(join(src, COMMIT))) {
    mkdirSync(src, { recursive: true })
    run('git', ['init', '--quiet'], src)
    run('git', ['fetch', '--quiet', '--depth', '1', 'https://github.com/ggml-org/whisper.cpp.git', COMMIT], src)
    writeFileSync(join(src, COMMIT), '')
  }
  // Without the changes of last time. The same line ends everywhere, or they would not be found on Windows.
  run('git', ['-c', 'advice.detachedHead=false', '-c', 'core.autocrlf=false', 'checkout', '--quiet', '--force', COMMIT], src)
  for (const [name, from, to] of CHANGES) {
    const file = join(src, name)
    const text = readFileSync(file, 'utf8')
    if (text.split(from).length !== 2) throw new Error(`The part of ${name} to change is not there once`)
    writeFileSync(file, text.replace(from, () => to))
  }
}

function build(arch) {
  const to = join(root, 'speech', `${mac ? 'mac' : win ? 'win' : 'linux'}-${arch}`)
  const file = win ? 'whisper-cli.exe' : 'whisper-cli'
  const stamp = join(work, `${arch}.done`)
  if (existsSync(join(to, file)) && existsSync(stamp) && readFileSync(stamp, 'utf8') === own) return console.log(`speech: ${arch} is there already`)
  source()
  const at = join(work, arch)
  run('cmake', [
    '-S', src, '-B', at, '-DCMAKE_BUILD_TYPE=Release', '-DBUILD_SHARED_LIBS=OFF', '-DWHISPER_BUILD_TESTS=OFF', '-DWHISPER_BUILD_SERVER=OFF', '-DWHISPER_BUILD_EXAMPLES=ON',
    // For every computer of this kind, and not only for the one that builds it.
    '-DGGML_NATIVE=OFF', '-DGGML_OPENMP=OFF', '-DGGML_CCACHE=OFF', '-DGGML_BLAS=OFF',
    ...(mac ? [`-DCMAKE_OSX_ARCHITECTURES=${arch === 'x64' ? 'x86_64' : 'arm64'}`, '-DCMAKE_OSX_DEPLOYMENT_TARGET=12.0',
      // The graphics chips of Intel Macs are not made for this. Their processors are.
      `-DGGML_METAL=${arch === 'x64' ? 'OFF' : 'ON'}`, '-DGGML_METAL_EMBED_LIBRARY=ON'] : []),
    // Without anything from the system, so that it also starts on an older Linux and on a Windows without Visual C++.
    ...(win ? ['-A', arch === 'arm64' ? 'ARM64' : 'x64', '-DCMAKE_POLICY_DEFAULT_CMP0091=NEW', '-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded'] : mac ? [] : ['-DCMAKE_EXE_LINKER_FLAGS=-static -s'])
  ])
  run('cmake', ['--build', at, '--config', 'Release', '--target', 'whisper-cli', '--parallel', '4'])
  mkdirSync(to, { recursive: true })
  const made = [join(at, 'bin', 'Release', file), join(at, 'bin', file)].find((f) => existsSync(f))
  copyFileSync(made, join(to, file))
  if (mac) run('strip', ['-x', join(to, file)])
  if (!win) chmodSync(join(to, file), 0o755)
  // Finds out where someone speaks, because Whisper makes up sentences where nobody does.
  copyFileSync(join(src, 'models', 'for-tests-silero-v6.2.0-ggml.bin'), join(to, 'voice.bin'))
  writeFileSync(stamp, own)
  console.log(`speech: built for ${arch}`)
}

/** 32 MB, good enough for a clear voice in English. */
async function model() {
  const to = join(work, 'ggml-tiny-q5_1.bin')
  const sum = (data) => createHash('sha256').update(data).digest('hex')
  const right = '818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7'
  if (!existsSync(to) || sum(readFileSync(to)) !== right) {
    const r = await fetch('https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny-q5_1.bin')
    const data = Buffer.from(await r.arrayBuffer())
    if (!r.ok || sum(data) !== right) throw new Error(`This is not the model it should be (${r.status})`)
    mkdirSync(work, { recursive: true })
    writeFileSync(to, data)
  }
  console.log(to)
}

const [what] = process.argv.slice(2)
if (what === 'model') await model()
else for (const arch of what === 'all' ? (mac ? ['arm64', 'x64'] : [process.arch]) : [what ?? process.arch]) build(arch)
