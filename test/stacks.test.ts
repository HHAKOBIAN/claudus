import { describe, expect, it } from 'vitest'
import { localUrl, PROGRAMS, stacksIn, usual, type Look } from '../src/shared/stacks'

/** A file with text describes the project, one without only exists. */
const at = (dir: string, files: Record<string, string | null>): Look => ({
  dir, names: Object.keys(files), text: Object.fromEntries(Object.entries(files).filter((f): f is [string, string] => f[1] !== null))
})
const stacks = (files: Record<string, string | null>, platform = 'linux', ...below: Look[]) => stacksIn([at('', files), ...below], platform)
/** "Django: run=… test=…" as an object, for the first stack. */
const does = (...a: Parameters<typeof stacks>): Record<string, string> => {
  const [s] = stacks(...a)
  return { is: s.name, ...Object.fromEntries(s.tasks.map((t) => [t.role === 'more' ? t.name : t.role, t.command])) }
}
const pkg = (scripts: object, dependencies: object = {}, more: object = {}): string => JSON.stringify({ scripts, dependencies, ...more })

describe('stacks', () => {
  it('knows JavaScript projects and their package manager', () => {
    const scripts = { dev: 'nuxt dev', build: 'nuxt build', prebuild: 'x', test: 'vitest', lint: 'eslint .', 'db:seed': 'x', preview: 'x', postinstall: 'x', 'a; rm -rf ~': 'x', '-x': 'x' }
    expect(does({ 'package.json': pkg(scripts, { nuxt: '4', vue: '3' }), 'pnpm-lock.yaml': null, node_modules: null })).toEqual({
      is: 'Nuxt', run: 'pnpm run dev', build: 'pnpm run build', test: 'pnpm run test', check: 'pnpm run lint', install: 'pnpm install', 'db:seed': 'pnpm run db:seed', preview: 'pnpm run preview'
    })
    // A new worktree has no packages yet.
    expect(does({ 'package.json': pkg({ 'start:dev': 'x', start: 'x' }, { '@nestjs/core': '1' }) })).toMatchObject({ is: 'NestJS', run: 'npm install && npm run start:dev' })
    expect(does({ 'package.json': pkg({ start: 'x', test: 'echo "Error: no test specified" && exit 1' }), 'yarn.lock': null })).toEqual({ is: 'Node.js', run: 'yarn run start' })
    expect(does({ 'package.json': pkg({}, {}, { main: 'index.js' }), 'index.js': null })).toEqual({ is: 'Node.js', run: 'node index.js' })
    expect(does({ 'package.json': pkg({ dev: 'x' }, {}, { packageManager: 'bun@1.3.0' }) }).run).toBe('bun run dev')
    expect(stacks({ 'package.json': '{"type":"module"}' })).toEqual([])
    expect(stacks({ 'package.json': '{ broken' })).toEqual([])
  })
  it('knows what a project is written in', () => {
    const language = (...a: Parameters<typeof stacks>): string | undefined => stacks(...a)[0]?.language
    const vue = pkg({ dev: 'vite' }, { vue: '3' })
    expect(language({ 'package.json': vue })).toBe('JavaScript')
    expect(language({ 'package.json': vue, 'tsconfig.json': null })).toBe('TypeScript')
    expect(language({ 'package.json': pkg({ dev: 'vite' }, { vue: '3', typescript: '5' }) })).toBe('TypeScript')
    expect(language({ 'manage.py': null, 'requirements.txt': 'Django==6' })).toBe('Python')
    expect(language({ 'go.mod': 'module x', 'main.go': 'package main\nfunc main() {}' })).toBe('Go')
    expect(language({ 'Cargo.toml': '[package]\nname = "x"' })).toBe('Rust')
    expect(language({ 'build.gradle.kts': 'plugins { kotlin("jvm") }' })).toBe('Kotlin')
    expect(language({ 'build.gradle': "plugins { id 'java' }" })).toBe('Java')
    expect(language({ 'CMakeLists.txt': 'add_executable(x main.c)', 'main.c': null })).toBe('C')
    expect(language({ 'CMakeLists.txt': 'add_executable(x main.cpp)', 'main.cpp': null })).toBe('C++')
    expect(language({ 'index.html': null })).toBe('HTML')
    expect(language({ Makefile: 'all:\n\ttrue\n' })).toBeUndefined()
  })
  it('knows the parts of a project', () => {
    const all = stacks({ 'package.json': pkg({ lint: 'x' }), 'pnpm-workspace.yaml': null, node_modules: null }, 'linux',
      at('apps/api', { 'package.json': pkg({ dev: 'x' }, { '@nestjs/core': '1' }) }), at('apps/web', { 'package.json': pkg({ dev: 'x' }, { nuxt: '1' }) }),
      at('mobile', { 'pubspec.yaml': 'sdk: flutter' }))
    expect(all.map((s) => [s.dir, s.name, s.tasks.find((t) => t.role === 'run')?.command])).toEqual([
      ['', 'Node.js', undefined], ['apps/api', 'NestJS', 'pnpm run dev'], ['apps/web', 'Nuxt', 'pnpm run dev'], ['mobile', 'Flutter', 'flutter run']
    ])
    // Which of the three is meant is not clear, until one was chosen.
    expect(usual(all, 'run')).toBeUndefined()
    expect(usual(all, 'run', 'apps/web|node|run|Run')?.id).toBe('apps/web|node|run|Run')
    expect(usual(all, 'check')?.command).toBe('pnpm run lint')
    expect(new Set(all.flatMap((s) => s.tasks.map((t) => t.id))).size).toBe(all.flatMap((s) => s.tasks).length)
  })
  it('knows Python', () => {
    expect(does({ 'manage.py': null, 'requirements.txt': 'Django==6\npytest-django\n', '.venv': null })).toEqual({
      is: 'Django', run: '.venv/bin/python manage.py runserver', test: '.venv/bin/python manage.py test', install: '.venv/bin/python -m pip install -r requirements.txt', 'Update the database': '.venv/bin/python manage.py migrate'
    })
    const fast = { 'app/main.py': 'from fastapi import FastAPI\n\napi: FastAPI = FastAPI(title="x")\n', 'pyproject.toml': '[project]\ndependencies = ["fastapi", "ruff>=1", "pytest"]\n' }
    expect(does({ ...fast, 'uv.lock': null })).toEqual({ is: 'FastAPI', run: 'uv run python -m uvicorn app.main:api --reload', test: 'uv run python -m pytest', check: 'uv run python -m ruff check .', install: 'uv sync' })
    expect(does({ 'app.py': 'app = Flask(__name__)', 'requirements.txt': 'flask' }).run).toBe('python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt && .venv/bin/python -m flask --app app run --debug')
    expect(does({ 'app.py': 'app = Flask(__name__)', 'requirements.txt': 'flask', venv: null }, 'win32').run).toBe('venv\\Scripts\\python -m flask --app app run --debug')
    expect(stacks({ 'requirements.txt': 'fastapi', 'app/main.py': 'app = FastAPI()' }, 'linux', at('app', { 'main.py': 'app = FastAPI()' }), at('public', { 'index.php': null }))).toHaveLength(1)
    expect(does({ 'main.py': 'print(1)' })).toEqual({ is: 'Python', run: 'python3 main.py' })
    expect(does({ 'pyproject.toml': '[tool.poetry]\n[tool.poetry.scripts]\nshop = "shop:main"\n' }).run).toBe('poetry install && poetry run shop')
  })
  it('knows Go and Rust', () => {
    expect(does({ 'go.mod': null, 'main.go': null })).toMatchObject({ is: 'Go', run: 'go run .', build: 'go build -o bin/ ./...', test: 'go test ./...' })
    expect(does({ 'go.mod': null, 'cmd/api': null, 'cmd/worker': null, 'cmd/x.md': null })).toMatchObject({ run: 'go run ./cmd/api', 'Run worker': 'go run ./cmd/worker' })
    expect(does({ 'go.mod': null })).toMatchObject({ build: 'go build ./...' })
    expect(does({ 'go.mod': null })).not.toHaveProperty('run')
    const toml = '[package]\nedition = "2024"\nname = "shop"\n'
    expect(does({ 'Cargo.toml': toml, 'src/main.rs': null })).toMatchObject({ is: 'Rust', run: 'cargo run', build: 'cargo build' })
    expect(does({ 'Cargo.toml': toml, 'src/main.rs': null, 'src/bin/import.rs': null })).toMatchObject({ run: 'cargo run --bin shop', 'Run import': 'cargo run --bin import' })
    expect(does({ 'Cargo.toml': toml, 'src/lib.rs': null })).not.toHaveProperty('run')
  })
  it('knows Java, Kotlin and Android', () => {
    expect(does({ 'build.gradle.kts': 'plugins { id("org.springframework.boot") version "4" }', gradlew: null })).toEqual({ is: 'Spring Boot', run: './gradlew bootRun', build: './gradlew build', test: './gradlew test' })
    expect(does({ 'settings.gradle.kts': '', 'gradlew.bat': null }, 'win32', at('app', { 'build.gradle.kts': 'plugins {\n  kotlin("jvm")\n  application\n}' }))).toMatchObject({ is: 'Kotlin', run: '.\\gradlew run' })
    expect(stacks({ 'settings.gradle.kts': '', gradlew: null }, 'linux', at('app', { 'build.gradle.kts': 'id("com.android.application")' })).map((s) => [s.name, s.tasks[0].command])).toEqual([['Android', './gradlew installDebug']])
    expect(does({ 'pom.xml': '<artifactId>spring-boot-starter-parent</artifactId>', mvnw: null })).toEqual({ is: 'Spring Boot', run: './mvnw spring-boot:run', build: './mvnw package', test: './mvnw test' })
    expect(does({ 'pom.xml': '<project/>' })).toEqual({ is: 'Java', build: 'mvn package', test: 'mvn test' })
  })
  it('knows .NET', () => {
    const web = at('src/Shop Api', { 'Api.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web">' })
    expect(does({ 'Shop.sln': null }, 'linux', at('src/Core', { 'Core.csproj': '<Project Sdk="Microsoft.NET.Sdk">' }), web)).toEqual({ is: 'ASP.NET', run: 'dotnet run --project "src/Shop Api"', build: 'dotnet build', test: 'dotnet test', install: 'dotnet restore' })
    expect(stacks({ 'Shop.sln': null }, 'linux', web)).toHaveLength(1)
    expect(does({ 'Tool.csproj': '<OutputType>Exe</OutputType>' }).run).toBe('dotnet run')
  })
  it('knows PHP and Ruby', () => {
    const composer = JSON.stringify({ require: { php: '^8', 'laravel/framework': '^13' }, scripts: { dev: 'x', 'post-install-cmd': 'x' } })
    expect(does({ artisan: null, 'composer.json': composer, vendor: null, 'public/index.php': null })).toMatchObject({ is: 'Laravel', run: 'php artisan serve', test: 'php artisan test', dev: 'composer run dev' })
    // With pages of its own, Laravel starts both. The button is for the whole app, not only for Vite.
    const app = { artisan: null, 'composer.json': composer, vendor: null, 'package.json': pkg({ dev: 'vite' }, { vite: '7' }) }
    expect(usual(stacks(app), 'run')?.command).toBe('npm install && composer run dev')
    expect(usual(stacks(app, 'win32'), 'run')?.command).toBe('php artisan serve')
    expect(stacks(app).map((s) => s.name)).toEqual(['Laravel', 'Vite'])
    expect(does({ artisan: null, 'composer.json': composer }).run).toBe('composer install && php artisan serve')
    expect(does({ 'index.php': null })).toEqual({ is: 'PHP', run: 'php -S localhost:8000' })
    expect(does({ Gemfile: 'gem "rails", "~> 8"', 'bin/rails': null, 'bin/dev': null })).toMatchObject({ is: 'Ruby on Rails', run: 'bundle install && bin/dev', test: 'bundle install && bin/rails test' })
    expect(does({ Gemfile: 'gem "rails"', 'bin/rails': null, 'bin/dev': null }, 'win32').run).toBe('bundle install && ruby bin/rails server')
  })
  it('knows Flutter, Swift and C', () => {
    const app = { 'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\n', android: null, ios: null, web: null, 'test/a_test.dart': null }
    expect(does(app, 'darwin')).toEqual({ is: 'Flutter', run: 'flutter run', build: 'flutter build apk', test: 'flutter test', check: 'flutter analyze', install: 'flutter pub get', 'Build for iPhone': 'flutter build ios', 'Build for the web': 'flutter build web' })
    // Its Android folder is a part of the app, not a project of its own.
    expect(stacks(app, 'linux', at('android', { 'settings.gradle.kts': '', gradlew: null }))).toHaveLength(1)
    expect(does({ 'Package.swift': '.executableTarget(name: "x")', 'Tests/x': null })).toEqual({ is: 'Swift', run: 'swift run', build: 'swift build', test: 'swift test' })
    expect(does({ 'Shop.xcodeproj': null }, 'darwin')).toEqual({ is: 'Xcode', run: 'open Shop.xcodeproj' })
    expect(stacks({ 'Shop.xcodeproj': null })).toEqual([])
    expect(stacks({ '$(rm -rf ~).xcodeproj': null }, 'darwin')).toEqual([])
    expect(does({ 'CMakeLists.txt': 'add_executable(shop main.c)' })).toEqual({ is: 'C and C++', run: 'cmake -B build && cmake --build build && ./build/shop', build: 'cmake -B build && cmake --build build' })
  })
  it('knows Make, Docker and a plain website', () => {
    expect(does({ Makefile: 'X := 1\n.PHONY: run\nrun: build\n\tx\nbuild:\n\tx\ninstall:\n\tx\n%.o: %.c\n' })).toEqual({ is: 'Make', run: 'make run', build: 'make build', install: 'make install' })
    expect(stacks({ Makefile: 'install:\n' })[0].tasks.map((t) => t.role)).toEqual(['build', 'more'])
    expect(does({ 'compose.yaml': null, Dockerfile: null }).run).toBe('docker compose up')
    expect(stacks({}, 'linux', at('deploy', { 'compose.yaml': null }))).toEqual([])
    expect(does({ 'index.html': null })).toEqual({ is: 'Website', run: 'python3 -m http.server 8000 --bind 127.0.0.1' })
    expect(stacks({ 'readme.md': null })).toEqual([])
  })
  it('can name every program it needs', () => {
    const all: Record<string, string>[] = [{ 'package.json': pkg({ a: 'x' }) }, { 'main.py': '' }, { 'go.mod': '' }, { 'Cargo.toml': '' }, { 'build.gradle': '' }, { 'pom.xml': '' }, { 'a.sln': '' }, { 'index.php': '', 'composer.json': '{"require":{"a/b":"1"}}' }, { Gemfile: '' }, { 'pubspec.yaml': '' }, { 'Package.swift': '' }, { 'CMakeLists.txt': '' }, { Makefile: '' }, { Dockerfile: '' }]
    for (const files of all) {
      const [s] = stacks(files)
      expect(s, JSON.stringify(files)).toBeDefined()
      for (const n of s.needs) expect(PROGRAMS[n], n).toBeDefined()
    }
  })
  it('finds the address of a server in what it prints', () => {
    expect(localUrl('  \x1b[32m➜\x1b[39m  Local:   \x1b[36mhttp://localhost:\x1b[1m5173\x1b[22m/\x1b[39m\r\n')).toBe('http://localhost:5173/')
    expect(localUrl('Serving HTTP on 127.0.0.1 port 8000 (http://127.0.0.1:8000/) ...')).toBe('http://127.0.0.1:8000/')
    expect(localUrl('Listening on http://0.0.0.0:3000.\n')).toBe('http://localhost:3000/')
    expect(localUrl('Tomcat started on port 8080 (http) with context path')).toBe('http://localhost:8080/')
    // The rest of the number may still come.
    expect(localUrl('http://localhost:51')).toBeUndefined()
    expect(localUrl('See https://nuxt.com/docs for more\n')).toBeUndefined()
  })
})
