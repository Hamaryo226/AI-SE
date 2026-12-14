import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../lab/', import.meta.url);
const text = file => readFileSync(new URL(file, root), 'utf8');
const json = file => JSON.parse(text(file));
const settings = app => {
  const entries = text(app + '/application.properties').split(/\r?\n/)
    .filter(line => line && !line.startsWith('#'))
    .map(line => line.split('='));
  assert.equal(new Set(entries.map(([name]) => name)).size, entries.length);
  return Object.fromEntries(entries);
};

for (const [app, packaging] of [['legacy', 'war'], ['modern', 'jar']]) {
  test('LAB-BUILD ' + app + ' のJavaソース一覧・Java 17・接続と起動時抑止設定の静的照合', () => {
    const xml = text(app + '/pom.xml');
    assert.match(xml, /<artifactId>spring-boot-starter-parent<\/artifactId>\s*<version>3\.5\.16<\/version>/);
    assert.ok(xml.includes('<packaging>' + packaging + '</packaging>'));
    assert.ok(xml.includes('<maven.compiler.release>17</maven.compiler.release>'));
    assert.ok(xml.includes('<sourceDirectory>${project.basedir}</sourceDirectory>'));
    const compiler = xml.match(/<artifactId>maven-compiler-plugin<\/artifactId>([\s\S]*?)<\/plugin>/)[1];
    const selected = Array.from(compiler.matchAll(/<include>([^<]+)<\/include>/g), m => m[1]).sort();
    const java = readdirSync(new URL(app + '/', root)).filter(name => name.endsWith('.java')).sort();
    assert.deepEqual(selected, java);
    assert.ok(java.length >= 3);
    for (const file of java) assert.ok(text(app + '/' + file).startsWith('package aise.lab.' + app + ';'));
    assert.ok(xml.includes('<include>application.properties</include>'));
    assert.doesNotMatch(xml, /\.sql<|<repositories>|<pluginRepositories>|<artifactId>exec-maven-plugin/);
    const config = settings(app);
    assert.equal(config['spring.sql.init.mode'], 'never');
    assert.equal(config['spring.batch.jdbc.initialize-schema'], 'never');
    assert.equal(config['spring.batch.job.enabled'], 'false');
    assert.equal(config['spring.datasource.url'], '${AISE_LAB_JDBC_URL}');
    assert.equal(config['spring.datasource.username'], '${AISE_LAB_READ_USER}');
    assert.equal(config['spring.datasource.password'], '${AISE_LAB_READ_PASSWORD}');
  });
}

test('LAB-BUILD WARのJSP、jQuery、SOAP、外部コンテナの組み込み定義', () => {
  const xml = text('legacy/pom.xml');
  const java = text('legacy/LegacyApplication.java');
  const config = settings('legacy');
  assert.match(xml, /<artifactId>spring-boot-starter-tomcat<\/artifactId>\s*<scope>provided<\/scope>/);
  assert.match(java, /extends SpringBootServletInitializer/);
  assert.ok(xml.includes('<targetPath>' + config['spring.mvc.view.prefix'].slice(1,-1) + '</targetPath>'));
  assert.ok(xml.includes('<include>members' + config['spring.mvc.view.suffix'] + '</include>'));
  assert.ok(text('legacy/members.jsp').includes('/assets/jquery.min.js'));
  const jquery = xml.match(/<artifactId>jquery<\/artifactId>\s*<version>([^<]+)<\/version>/)[1];
  assert.ok(java.includes('/webjars/jquery/' + jquery + '/dist/'));
  assert.ok(java.includes('"/assets/**"'));
  assert.equal(config['spring.webservices.wsdl-locations'], 'classpath:/wsdl/');
  assert.ok(xml.includes('<targetPath>wsdl</targetPath>'));
  assert.ok(xml.includes('<include>contract.wsdl</include>'));
  assert.ok(text('legacy/contract.wsdl').includes(config['spring.webservices.path'] + '/contracts'));
});

test('LAB-BUILD Vueエントリ、型検査、配布先、RESTパス、Batch依存の静的照合', () => {
  const xml = text('modern/pom.xml');
  const pkg = json('modern/package.json');
  assert.equal(pkg.private, true);
  for (const version of Object.values({...pkg.dependencies, ...pkg.devDependencies}))
    assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ['build','check']);
  assert.equal(pkg.scripts.build, 'vue-tsc --noEmit -p tsconfig.json && vite build');
  const config = json('modern/tsconfig.json');
  assert.equal(config.compilerOptions.strict, true);
  assert.deepEqual(config.include, ['main.ts', 'Members.vue']);
  assert.match(text('modern/index.html'), /id="members"[\s\S]*src="\/main.ts"/);
  assert.match(text('modern/main.ts'), /from '.\/Members.vue'[\s\S]*mount\('#members'\)/);
  assert.ok(text('modern/Members.vue').includes("fetch('/api/members'"));
  assert.ok(text('modern/MemberApplication.java').includes('@GetMapping("/api/members")'));
  assert.ok(text('modern/vite.config.mjs').includes("outDir: 'dist'"));
  assert.ok(xml.includes('<directory>${project.basedir}/dist</directory>'));
  assert.ok(xml.includes('<targetPath>static</targetPath>'));
  assert.ok(xml.includes('<mainClass>aise.lab.modern.MemberApplication</mainClass>'));
  assert.ok(xml.includes('<artifactId>spring-boot-starter-batch</artifactId>'));
});
