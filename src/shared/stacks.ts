/** Recognises what a project is made with, and how that is started, built and tested. */

export type Role = 'run' | 'build' | 'test' | 'check' | 'install' | 'more'
export interface Task {
  /** Folder, stack and name. The main process looks the command up again with it. */
  id: string
  role: Role
  name: string
  command: string
}
export interface Stack {
  /** Inside the project, empty for the project itself. */
  dir: string
  name: string
  /** What it is written in, where that is known. */
  language?: string
  tasks: Task[]
  /** The programs it starts. */
  needs: string[]
  /** One of them that this computer does not have. */
  missing?: { name: string; get: string }
}

/** One folder: what is in it (some folders one level deeper, as "src/main.rs"), and the text of the files that describe it. */
export interface Look { dir: string; names: string[]; text: Record<string, string> }

export const PROGRAMS: Record<string, { name: string; get: string }> = {
  npm: { name: 'Node.js', get: 'https://nodejs.org/en/download' },
  node: { name: 'Node.js', get: 'https://nodejs.org/en/download' },
  pnpm: { name: 'pnpm', get: 'https://pnpm.io/installation' },
  yarn: { name: 'Yarn', get: 'https://yarnpkg.com/getting-started/install' },
  bun: { name: 'Bun', get: 'https://bun.sh/docs/installation' },
  python: { name: 'Python', get: 'https://www.python.org/downloads/' },
  python3: { name: 'Python', get: 'https://www.python.org/downloads/' },
  uv: { name: 'uv', get: 'https://docs.astral.sh/uv/getting-started/installation/' },
  poetry: { name: 'Poetry', get: 'https://python-poetry.org/docs/#installation' },
  pipenv: { name: 'Pipenv', get: 'https://pipenv.pypa.io/en/latest/installation.html' },
  go: { name: 'Go', get: 'https://go.dev/doc/install' },
  cargo: { name: 'Rust', get: 'https://www.rust-lang.org/tools/install' },
  java: { name: 'Java', get: 'https://adoptium.net/temurin/releases/' },
  gradle: { name: 'Gradle', get: 'https://gradle.org/install/' },
  mvn: { name: 'Maven', get: 'https://maven.apache.org/install.html' },
  dotnet: { name: '.NET', get: 'https://dotnet.microsoft.com/download' },
  php: { name: 'PHP', get: 'https://www.php.net/manual/en/install.php' },
  composer: { name: 'Composer', get: 'https://getcomposer.org/download/' },
  ruby: { name: 'Ruby', get: 'https://www.ruby-lang.org/en/documentation/installation/' },
  bundle: { name: 'Bundler', get: 'https://bundler.io' },
  flutter: { name: 'Flutter', get: 'https://docs.flutter.dev/get-started' },
  dart: { name: 'Dart', get: 'https://dart.dev/get-dart' },
  swift: { name: 'Swift', get: 'https://www.swift.org/install/' },
  cmake: { name: 'CMake', get: 'https://cmake.org/download/' },
  make: { name: 'Make', get: 'https://www.gnu.org/software/make/' },
  docker: { name: 'Docker', get: 'https://docs.docker.com/get-started/get-docker/' }
}

type Draft = [Role, string, string]
interface Found {
  name: string
  /** Where its kind does not say it. */
  language?: string
  needs: string[]
  tasks: (Draft | false | '' | undefined)[]
  /** Serves the whole app. A package.json next to it is only for its pages. */
  whole?: boolean
}
interface Place {
  here: Look
  /** The project itself, when `here` is a folder in it. */
  top?: Look
  /** Folders in it, when `here` is the project itself. */
  below: Look[]
  win: boolean
  mac: boolean
}

/** Names from files become part of a command. One with a quote or a "$" in it could be a command of its own. */
const SAFE = /^[\w.@+][\w .@+/:-]*$/
const quoted = (s: string): string => (s.includes(' ') ? `"${s}"` : s)
const has = (l: Look | undefined, ...names: string[]): boolean => names.some((n) => l?.names.includes(n))
const holds = (l: Look, folder: string): boolean => l.names.some((n) => n === folder || n.startsWith(`${folder}/`))
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
function json(text?: string): Record<string, unknown> | undefined {
  try {
    return text === undefined ? undefined : obj(JSON.parse(text))
  } catch {
    return undefined
  }
}
const first = (names: string[], ...wanted: string[]): string | undefined => wanted.find((n) => names.includes(n))

const FRAMEWORKS: [string, string][] = [
  ['nuxt', 'Nuxt'], ['next', 'Next.js'], ['@nestjs/core', 'NestJS'], ['@angular/core', 'Angular'], ['electron', 'Electron'], ['expo', 'Expo'],
  ['react-native', 'React Native'], ['astro', 'Astro'], ['@sveltejs/kit', 'SvelteKit'], ['svelte', 'Svelte'], ['vue', 'Vue'], ['react', 'React'],
  ['fastify', 'Fastify'], ['express', 'Express'], ['vite', 'Vite']
]

function node({ here, top }: Place): Found | undefined {
  const pkg = json(here.text['package.json'])
  if (!pkg) return
  const lock = (l?: Look): string | undefined =>
    /^(npm|pnpm|yarn|bun)@/.exec(String(json(l?.text['package.json'])?.packageManager ?? ''))?.[1] ??
    (has(l, 'pnpm-lock.yaml', 'pnpm-workspace.yaml') ? 'pnpm' : has(l, 'yarn.lock') ? 'yarn' : has(l, 'bun.lock', 'bun.lockb') ? 'bun' : has(l, 'package-lock.json') ? 'npm' : undefined)
  const pm = lock(here) ?? lock(top) ?? 'npm'
  const deps = { ...obj(pkg.dependencies), ...obj(pkg.devDependencies) }
  const scripts = obj(pkg.scripts)
  const names = Object.keys(scripts).filter((n) => /^\w[\w:.-]*$/.test(n) && !/no test specified/.test(String(scripts[n])))
  // In a workspace, the packages can be in the project's own folder.
  const ready = !Object.keys(deps).length || [here, top].some((l) => has(l, 'node_modules', '.pnp.cjs'))
  const before = ready ? '' : `${pm} install && `
  const run = first(names, 'dev', 'develop', 'start:dev', 'start', 'serve')
  const build = first(names, 'build', 'compile')
  const checks = names.filter((n) => ['typecheck', 'type-check', 'check', 'lint'].includes(n))
  const known = [run, build, 'test', ...checks]
  const main = [pkg.main, 'server.js', 'index.js', 'app.js'].find((f): f is string => typeof f === 'string' && SAFE.test(f) && here.names.includes(f))
  const by = (n: string): string => `${before}${pm} run ${n}`
  // "prebuild" runs before "build" without being asked, and "prepare" with an install.
  const byItself = (n: string): boolean => /^(prepare|prepublishOnly|(pre|post)?install)$/.test(n) || (/^(pre|post)/.test(n) && names.includes(n.replace(/^(pre|post)/, '')))
  const tasks: Found['tasks'] = [
    run ? ['run', 'Run', by(run)] : main && !build && ['run', 'Run', `${before}node ${quoted(main)}`],
    build && ['build', 'Build', by(build)],
    names.includes('test') && ['test', 'Test', by('test')],
    ...checks.map((n): Draft => ['check', n === 'lint' ? 'Lint' : 'Check types', by(n)]),
    !!Object.keys(deps).length && ['install', 'Install packages', `${pm} install`],
    ...names.filter((n) => !known.includes(n) && !byItself(n)).map((n): Draft => ['more', n, by(n)])
  ]
  const typed = 'typescript' in deps || [here, top].some((l) => has(l, 'tsconfig.json'))
  return { name: FRAMEWORKS.find(([d]) => d in deps)?.[1] ?? 'Node.js', language: typed ? 'TypeScript' : 'JavaScript', needs: [pm], tasks }
}

function python({ here, top, win }: Place): Found | undefined {
  const { names, text } = here
  // A folder with only a main.py is a part of the project around it.
  if (!has(here, 'pyproject.toml', 'requirements.txt', 'manage.py', 'Pipfile', 'setup.py') && (top || !has(here, 'main.py', 'app.py'))) return
  const project = text['pyproject.toml'] ?? ''
  const deps = [project, text['requirements.txt'], text['Pipfile']].join('\n').toLowerCase()
  const uses = (d: string): boolean => new RegExp(`(^|[^\\w-])${d}([^\\w-]|$)`, 'm').test(deps)
  const tool = has(here, 'uv.lock') || project.includes('[tool.uv') ? 'uv' : has(here, 'poetry.lock') || project.includes('[tool.poetry') ? 'poetry' : has(here, 'Pipfile') ? 'pipenv' : ''
  const plain = win ? 'python' : 'python3'
  const inside = (venv: string): string => (win ? `${venv}\\Scripts\\python` : `${venv}/bin/python`)
  const venv = first(names, '.venv', 'venv')
  const what = has(here, 'requirements.txt') ? '-r requirements.txt' : /^\[project\]/m.test(project) || has(here, 'setup.py') ? '-e .' : ''
  const install = tool === 'uv' ? 'uv sync' : tool === 'poetry' ? 'poetry install' : tool === 'pipenv' ? 'pipenv install --dev'
    : what && `${venv ? '' : `${plain} -m venv .venv && `}${inside(venv ?? '.venv')} -m pip install ${what}`
  const before = !tool && !venv && what ? `${install} && ` : ''
  // Poetry needs a moment for this when everything is there, and leaves its lock file alone.
  const py = tool ? `${tool === 'poetry' ? 'poetry install && ' : ''}${tool} run python` : before + (venv || what ? inside(venv ?? '.venv') : plain)

  const files = ['main.py', 'app.py', 'app/main.py', 'src/main.py', 'api.py', 'wsgi.py', 'app/__init__.py'].filter((f) => names.includes(f))
  const module = (f: string): string => f.replace(/(\/__init__)?\.py$/, '').replaceAll('/', '.')
  const made = (kind: string): [string, string] | undefined => {
    for (const f of files) {
      const m = new RegExp(`^(\\w+)\\s*(?::[^=\\n]+)?=\\s*${kind}\\(`, 'm').exec(text[f] ?? '')
      if (m) return [module(f), m[1]]
    }
  }
  const fast = made('FastAPI')
  const flask = made('Flask') ?? (uses('flask') && files[0] ? [module(files[0])] : undefined)
  const script = tool ? /^\[(?:project|tool\.poetry)\.scripts\]\s*\n\s*"?([\w.-]+)"?\s*=/m.exec(project)?.[1] : undefined
  const django = has(here, 'manage.py')
  const run = django ? `${py} manage.py runserver`
    : fast ? `${py} -m uvicorn ${fast.join(':')} --reload`
    : uses('streamlit') && files[0] ? `${py} -m streamlit run ${files[0]}`
    : flask ? `${py} -m flask --app ${flask[0]} run --debug`
    : script ? `${tool === 'poetry' ? 'poetry install && ' : ''}${tool} run ${script}`
    : files[0] ? `${py} ${files[0]}` : ''
  const pytest = uses('pytest') || has(here, 'pytest.ini', 'conftest.py', 'tests/conftest.py')
  return {
    name: django ? 'Django' : fast ? 'FastAPI' : flask ? 'Flask' : uses('streamlit') ? 'Streamlit' : 'Python',
    needs: [tool || plain], whole: django,
    tasks: [
      run && ['run', 'Run', run],
      pytest ? ['test', 'Test', `${py} -m pytest`] : django && ['test', 'Test', `${py} manage.py test`],
      uses('ruff') && ['check', 'Lint', `${py} -m ruff check .`],
      install && ['install', 'Install packages', install],
      django && ['more', 'Update the database', `${py} manage.py migrate`]
    ]
  }
}

function go({ here }: Place): Found | undefined {
  if (!has(here, 'go.mod')) return
  const programs = here.names.filter((n) => n.startsWith('cmd/') && SAFE.test(n) && !/\.\w+$/.test(n))
  const main = has(here, 'main.go')
  const runs = [...(main ? ['.'] : []), ...programs.map((p) => `./${p}`)]
  return {
    name: 'Go', needs: ['go'],
    tasks: [
      runs[0] && ['run', 'Run', `go run ${quoted(runs[0])}`],
      ['build', 'Build', runs.length ? 'go build -o bin/ ./...' : 'go build ./...'], ['test', 'Test', 'go test ./...'], ['check', 'Check', 'go vet ./...'],
      ['install', 'Install packages', 'go mod download'],
      ...runs.slice(1).map((r): Draft => ['more', `Run ${r.slice(6)}`, `go run ${quoted(r)}`])
    ]
  }
}

function rust({ here }: Place): Found | undefined {
  const toml = here.text['Cargo.toml']
  if (toml === undefined) return
  const extra = [...new Set(here.names.filter((n) => n.startsWith('src/bin/')).map((n) => n.slice(8).replace(/\.rs$/, '')))].filter((n) => SAFE.test(n))
  const name = /^\[package\][^[]*?^name\s*=\s*"([\w-]+)"/ms.exec(toml)?.[1]
  const bins = [...(has(here, 'src/main.rs') && name ? [name] : []), ...extra]
  // With several programs, cargo wants to know which one.
  const one = (b: string): string => (bins.length > 1 && !/^default-run\s*=/m.test(toml) ? `cargo run --bin ${quoted(b)}` : 'cargo run')
  return {
    name: 'Rust', needs: ['cargo'],
    tasks: [
      (bins[0] || /^\[\[bin\]\]/m.test(toml)) && ['run', 'Run', one(bins[0])],
      ['build', 'Build', 'cargo build'], ['test', 'Test', 'cargo test'], ['check', 'Check', 'cargo check'],
      ['more', 'Build for release', 'cargo build --release'],
      ...bins.slice(1).map((b): Draft => ['more', `Run ${b}`, `cargo run --bin ${quoted(b)}`])
    ]
  }
}

function gradle({ here, below, win }: Place): Found | undefined {
  const files = ['build.gradle', 'build.gradle.kts', 'app/build.gradle', 'app/build.gradle.kts'].filter((f) => here.names.includes(f))
  if (!has(here, 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts')) return
  const text = [...files.map((f) => here.text[f]), ...below.flatMap((l) => [l.text['build.gradle'], l.text['build.gradle.kts']])].join('\n')
  const own = has(here, win ? 'gradlew.bat' : 'gradlew')
  const g = own ? (win ? '.\\gradlew' : './gradlew') : 'gradle'
  const needs = ['java', ...(own ? [] : ['gradle'])]
  const language = /kotlin/i.test(text) ? 'Kotlin' : 'Java'
  if (/com\.android\.application|plugins\.android\.application/.test(text))
    return { name: 'Android', language, needs, tasks: [['run', 'Install on a device', `${g} installDebug`], ['build', 'Build', `${g} assembleDebug`], ['test', 'Test', `${g} test`], ['check', 'Lint', `${g} lint`]] }
  const spring = text.includes('org.springframework.boot')
  const app = /id\s*\(?\s*['"]application['"]|^\s*`?application`?\s*$|apply plugin:\s*['"]application['"]/m.test(text)
  return {
    name: spring ? 'Spring Boot' : language, language, needs,
    tasks: [spring ? ['run', 'Run', `${g} bootRun`] : app && ['run', 'Run', `${g} run`], ['build', 'Build', `${g} build`], ['test', 'Test', `${g} test`]]
  }
}

function maven({ here, win }: Place): Found | undefined {
  const pom = here.text['pom.xml']
  if (pom === undefined) return
  const own = has(here, win ? 'mvnw.cmd' : 'mvnw')
  const m = own ? (win ? '.\\mvnw' : './mvnw') : 'mvn'
  const spring = pom.includes('spring-boot')
  const quarkus = pom.includes('quarkus-maven-plugin')
  return {
    name: spring ? 'Spring Boot' : quarkus ? 'Quarkus' : 'Java', needs: ['java', ...(own ? [] : ['mvn'])],
    // With several modules, only a person knows which one to start.
    tasks: [pom.includes('<modules>') ? '' : spring ? ['run', 'Run', `${m} spring-boot:run`] : quarkus && ['run', 'Run', `${m} quarkus:dev`], ['build', 'Build', `${m} package`], ['test', 'Test', `${m} test`]]
  }
}

function dotnet({ here, below }: Place): Found | undefined {
  const file = /\.(slnx?|csproj|fsproj)$/
  if (!here.names.some((n) => file.test(n))) return
  const programs = [here, ...below].flatMap((l) =>
    Object.entries(l.text).filter(([n, t]) => /\.(cs|fs)proj$/.test(n) && /Sdk="Microsoft\.NET\.Sdk\.(Web|Worker|BlazorWebAssembly)"|<OutputType>\s*(Win)?Exe/i.test(t))
      .map(([, t]) => ({ dir: l.dir === here.dir ? '' : l.dir, web: t.includes('Sdk.Web"') })))
    .filter((p) => !p.dir || SAFE.test(p.dir))
  const one = (p: { dir: string }): string => (p.dir ? `dotnet run --project ${quoted(p.dir)}` : 'dotnet run')
  return {
    name: programs.some((p) => p.web) ? 'ASP.NET' : '.NET', needs: ['dotnet'],
    tasks: [
      programs[0] && ['run', 'Run', one(programs[0])],
      ['build', 'Build', 'dotnet build'], ['test', 'Test', 'dotnet test'], ['install', 'Install packages', 'dotnet restore'],
      ...programs.slice(1).map((p): Draft => ['more', `Run ${p.dir}`, one(p)])
    ]
  }
}

function php({ here, top, win }: Place): Found | undefined {
  const composer = json(here.text['composer.json'])
  if (!composer && (top || !has(here, 'index.php', 'public/index.php'))) return
  const deps = { ...obj(composer?.require), ...obj(composer?.['require-dev']) }
  const laravel = has(here, 'artisan')
  const packages = Object.keys(deps).some((d) => d.includes('/'))
  const before = packages && !has(here, 'vendor') ? 'composer install && ' : ''
  const scripts = Object.keys(obj(composer?.scripts)).filter((n) => /^\w[\w:.-]*$/.test(n) && !/^(pre|post)-/.test(n))
  // Laravel's own way to start everything, its pages too. A part of it does not work on Windows.
  const all = laravel && !win && scripts.includes('dev') && has(here, 'package.json')
  const run = all ? `${has(here, 'node_modules') ? '' : 'npm install && '}composer run dev` : laravel ? 'php artisan serve' : has(here, 'public/index.php') ? 'php -S localhost:8000 -t public' : has(here, 'index.php') ? 'php -S localhost:8000' : ''
  return {
    whole: laravel || 'symfony/framework-bundle' in deps,
    name: laravel ? 'Laravel' : 'symfony/framework-bundle' in deps ? 'Symfony' : 'PHP', needs: ['php', ...(packages ? ['composer'] : []), ...(all ? ['npm'] : [])],
    tasks: [
      run && ['run', 'Run', before + run],
      laravel ? ['test', 'Test', `${before}php artisan test`] : scripts.includes('test') ? ['test', 'Test', `${before}composer run test`] : 'phpunit/phpunit' in deps && ['test', 'Test', before + (win ? 'vendor\\bin\\phpunit' : 'vendor/bin/phpunit')],
      packages && ['install', 'Install packages', 'composer install'],
      laravel && ['more', 'Update the database', `${before}php artisan migrate`],
      all && ['more', 'Run only the server', `${before}php artisan serve`],
      ...scripts.filter((n) => n !== 'test' && !(all && n === 'dev')).map((n): Draft => ['more', n, `${before}composer run ${n}`])
    ]
  }
}

function ruby({ here, win }: Place): Found | undefined {
  const gems = here.text['Gemfile']
  if (gems === undefined) return
  const uses = (g: string): boolean => new RegExp(`^\\s*gem\\s+['"]${g}['"]`, 'm').test(gems)
  const rails = has(here, 'bin/rails')
  const bin = win ? 'ruby bin/rails' : 'bin/rails'
  // Nothing in the folder says whether the packages are there. When they are, this takes a second.
  const by = (command: string): string => `bundle install && ${command}`
  const run = rails ? (has(here, 'bin/dev') && !win ? 'bin/dev' : `${bin} server`) : uses('jekyll') ? 'bundle exec jekyll serve' : has(here, 'config.ru') ? 'bundle exec rackup' : ''
  return {
    name: rails ? 'Ruby on Rails' : uses('jekyll') ? 'Jekyll' : 'Ruby', needs: ['ruby', 'bundle'], whole: rails,
    tasks: [
      run && ['run', 'Run', by(run)],
      holds(here, 'spec') ? ['test', 'Test', by('bundle exec rspec')] : rails ? ['test', 'Test', by(`${bin} test`)] : has(here, 'Rakefile') && ['test', 'Test', by('bundle exec rake test')],
      uses('rubocop') && ['check', 'Lint', by('bundle exec rubocop')],
      ['install', 'Install packages', 'bundle install'],
      rails && ['more', 'Update the database', by(`${bin} db:migrate`)]
    ]
  }
}

function dart({ here, mac }: Place): Found | undefined {
  const spec = here.text['pubspec.yaml']
  if (spec === undefined) return
  const flutter = /sdk:\s*flutter/.test(spec)
  const tool = flutter ? 'flutter' : 'dart'
  const builds: [string, string, string][] = [['android', 'Android', 'apk'], ...(mac ? [['ios', 'iPhone', 'ios'], ['macos', 'Mac', 'macos']] as [string, string, string][] : []), ['web', 'the web', 'web']]
  const can = flutter ? builds.filter(([folder]) => has(here, folder)) : []
  return {
    name: flutter ? 'Flutter' : 'Dart', needs: [tool],
    tasks: [
      flutter ? ['run', 'Run', 'flutter run'] : holds(here, 'bin') && ['run', 'Run', 'dart run'],
      can[0] && ['build', `Build for ${can[0][1]}`, `flutter build ${can[0][2]}`],
      holds(here, 'test') && ['test', 'Test', `${tool} test`],
      ['check', 'Check', `${tool} analyze`], ['install', 'Install packages', `${tool} pub get`],
      ...can.slice(1).map(([, name, to]): Draft => ['more', `Build for ${name}`, `flutter build ${to}`])
    ]
  }
}

function swift({ here, mac }: Place): Found | undefined {
  const spec = here.text['Package.swift']
  if (spec !== undefined)
    return {
      name: 'Swift', needs: ['swift'],
      tasks: [/executableTarget|\.executable\(/.test(spec) && ['run', 'Run', 'swift run'], ['build', 'Build', 'swift build'], holds(here, 'Tests') && ['test', 'Test', 'swift test']]
    }
  const file = mac && ['.xcworkspace', '.xcodeproj'].map((e) => here.names.find((n) => n.endsWith(e) && SAFE.test(n))).find(Boolean)
  if (file) return { name: 'Xcode', needs: [], tasks: [['run', 'Open in Xcode', `open ${quoted(file)}`]] }
}

function cmake({ here, win }: Place): Found | undefined {
  const text = here.text['CMakeLists.txt']
  if (text === undefined) return
  const build = 'cmake -B build && cmake --build build'
  const program = /^\s*add_executable\s*\(\s*([\w.-]+)/im.exec(text)?.[1]
  return {
    name: 'C and C++', language: here.names.some((n) => /\.(cpp|cc|cxx|hpp)$/.test(n)) || !here.names.some((n) => n.endsWith('.c')) ? 'C++' : 'C', needs: ['cmake'],
    tasks: [
      program && ['run', 'Run', `${build} && ${win ? `build\\Debug\\${program}` : `./build/${program}`}`],
      ['build', 'Build', build],
      /enable_testing|include\s*\(\s*CTest/i.test(text) && ['test', 'Test', `${build} && ctest --test-dir build --output-on-failure${win ? ' -C Debug' : ''}`]
    ]
  }
}

function make({ here }: Place): Found | undefined {
  const text = ['GNUmakefile', 'makefile', 'Makefile'].map((f) => here.text[f]).find((t) => t !== undefined)
  if (text === undefined) return
  const names = [...new Set([...text.matchAll(/^([A-Za-z][\w-]*)[ \t]*:(?!=)/gm)].map((m) => m[1]))]
  const run = first(names, 'run', 'dev', 'start', 'serve', 'up')
  const build = first(names, 'build', 'all', 'compile')
  const checks = names.filter((n) => n === 'lint' || n === 'check')
  return {
    name: 'Make', needs: ['make'],
    tasks: [
      run && ['run', 'Run', `make ${run}`],
      ['build', 'Build', build ? `make ${build}` : 'make'],
      names.includes('test') && ['test', 'Test', 'make test'],
      ...checks.map((n): Draft => ['check', n === 'lint' ? 'Lint' : 'Check', `make ${n}`]),
      // "make install" puts things into the system, so it is only one of the others.
      ...names.filter((n) => ![run, build, 'test', ...checks].includes(n)).map((n): Draft => ['more', n, `make ${n}`])
    ]
  }
}

function docker({ here, top }: Place): Found | undefined {
  // Deeper ones are often for a server.
  if (top) return
  if (has(here, 'compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'))
    return { name: 'Docker Compose', needs: ['docker'], tasks: [['run', 'Run', 'docker compose up'], ['build', 'Build', 'docker compose build'], ['more', 'Remove the containers', 'docker compose down'], ['more', 'Follow the logs', 'docker compose logs -f']] }
  if (has(here, 'Dockerfile')) return { name: 'Docker', needs: ['docker'], tasks: [['build', 'Build', 'docker build .']] }
}

const KINDS = { node, python, go, rust, gradle, maven, dotnet, php, ruby, dart, swift, cmake, docker, make }
const LANGUAGES: Partial<Record<keyof typeof KINDS, string>> = { python: 'Python', go: 'Go', rust: 'Rust', maven: 'Java', dotnet: 'C#', php: 'PHP', ruby: 'Ruby', dart: 'Dart', swift: 'Swift' }
/** Their folders are built from the top, so a folder of its own would only repeat it. */
const FROM_TOP = ['rust', 'gradle', 'maven', 'dotnet', 'cmake', 'make']
/** Parts of an app made with Flutter or React Native. They are built from there. */
const GENERATED = /^(android|ios|macos|linux|windows|web)$/

/** The first one is the project itself, the others are folders in it. */
export function stacksIn(looks: Look[], platform: string): Stack[] {
  const [top, ...below] = looks
  if (!top) return []
  const app = has(top, 'pubspec.yaml', 'package.json')
  const out: Stack[] = []
  const atTop = new Set<string>()
  for (const here of [top, ...below.filter((l) => !app || !GENERATED.test(l.dir))]) {
    const nested = here !== top
    const whole: Stack[] = []
    const parts: Stack[] = []
    for (const [kind, find] of Object.entries(KINDS) as [keyof typeof KINDS, (p: Place) => Found | undefined][]) {
      if (nested && FROM_TOP.includes(kind) && atTop.has(kind)) continue
      const found = find({ here, top: nested ? top : undefined, below: nested ? [] : below, win: platform === 'win32', mac: platform === 'darwin' })
      const tasks = (found?.tasks ?? []).filter((t): t is Draft => !!t)
      if (!found || !tasks.length) continue
      if (!nested) atTop.add(kind)
      ;(found.whole ? whole : parts).push({ dir: here.dir, name: found.name, language: found.language ?? LANGUAGES[kind], needs: found.needs, tasks: tasks.map(([role, name, command]) => ({ id: `${here.dir}|${kind}|${role}|${name}`, role, name, command })) })
    }
    out.push(...whole, ...parts)
  }
  if (!out.length && has(top, 'index.html')) {
    const py = platform === 'win32' ? 'python' : 'python3'
    out.push({ dir: '', name: 'Website', language: 'HTML', needs: [py], tasks: [{ id: '|site|run|Run', role: 'run', name: 'Run', command: `${py} -m http.server 8000 --bind 127.0.0.1` }] })
  }
  return out
}

/** What a button does for this project: what the person chose last, else the project's own, else the only one there is. */
export function usual(stacks: Stack[], role: Role, last?: string): Task | undefined {
  const all = stacks.flatMap((s) => s.tasks.filter((t) => t.role === role).map((task) => ({ dir: s.dir, task })))
  return (all.find((x) => x.task.id === last) ?? all.find((x) => !x.dir) ?? (all.length === 1 ? all[0] : undefined))?.task
}

/** The address a server on this computer says it can be reached at. Waits for the end of it, as text arrives in pieces. */
export function localUrl(text: string): string | undefined {
  const plain = text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
  const m = /(https?):\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(:\d{2,5})?(\/[^\s'"<>()[\]]*)?(?=\.?[\s'"<>()[\],])/.exec(plain)
  // "localhost" can be another program than 127.0.0.1: on a Mac, AirPlay has localhost:5000. Only "every address" is not one to open.
  if (m) return `${m[1]}://${/^(0\.|\[::\])/.test(m[2]) ? 'localhost' : m[2]}${m[3] ?? ''}${m[4] ?? '/'}`
  const port = /started on ports?(?:\(s\))?:? (\d{2,5}) \(http\)/.exec(plain)?.[1]
  return port && `http://localhost:${port}/`
}
