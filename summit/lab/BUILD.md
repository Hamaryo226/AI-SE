# 会員管理システムのビルドと依存候補

**現在の確認範囲**　Node.js 24で設定とソースを静的に照合し、2本のPOMのXML整形式を検査しました。JDK・Maven・npmと各依存の取得、Javaコンパイル、JSP変換、Vue型検査・ビルド、DB接続、配備は未実施です。以下はインストールの承認や業務利用の推奨を表しません。

## 構成

- [旧系WAR](legacy/pom.xml) は既存のSpring MVCとSpring-WSを [LegacyApplication](legacy/LegacyApplication.java) で起動します。JSPは `WEB-INF/views/members.jsp`、WSDLはクラスパスの `wsdl/contract.wsdl`、jQueryはローカルWebJarの `dist/` を `/assets/` に割り当てます。外部Tomcatに配備してJSPを変換する構成です。
- [新系JAR](modern/pom.xml) は会員と契約のREST API、Spring Batchを含みます。単独ビルドはAPI・バッチ用です。任意の `with-ui` プロファイルでビルド済みVueを同じオリジンの静的資産として含めます。
- [Vue](modern/package.json) は [main.ts](modern/main.ts) から既存の [Members.vue](modern/Members.vue) を読み、型検査後にViteで `dist/` に出力します。Javaのビルドはnpmを起動しません。

## 依存候補と供給元

バージョンは再現用の候補です。Java系の供給経路はMaven Central、フロントエンドはnpm Registryを原典とし、導入時には許可された社内ミラー、ハッシュ、ライセンス原文、脆弱性評価、サポート期間を確認します。利用するJDKやDBの実物は環境ごとに記録します。

| 用途 | 候補・公開元 | ライセンスの確認対象 |
|---|---|---|
| JDK・ビルド | Eclipse Adoptium [Temurin 17.0.19+10](https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.19%2B10)、Apache [Maven 3.9.11](https://maven.apache.org/docs/3.9.11/release-notes.html) | GPL-2.0 with Classpath Exception、Apache-2.0 |
| Mavenプラグイン | Apache [Compiler 3.14.1](https://maven.apache.org/plugins-archives/maven-compiler-plugin-3.14.1/)、[WAR 3.4.0](https://central.sonatype.com/artifact/org.apache.maven.plugins/maven-war-plugin/3.4.0) | Apache-2.0 |
| Java共通 | Spring [Boot 3.5.16](https://docs.spring.io/spring-boot/3.5/system-requirements.html) の親POM、Web・JDBCスターター、Boot Maven Plugin | Apache-2.0 |
| 旧系・新系 | [Boot管理表](https://docs.spring.io/spring-boot/3.5/appendix/dependency-versions/coordinates.html) のWeb Services・Tomcat・Batch各スターター 3.5.16、Spring WS 4.1.4、Batch 5.2.6、Framework 6.2.19、Tomcat 10.1.55 | Apache-2.0。旧系の外部コンテナはServlet 6とJSP実行環境が必要 |
| 旧系JSP | Eclipse [JSTL API 3.0.2](https://central.sonatype.com/artifact/jakarta.servlet.jsp.jstl/jakarta.servlet.jsp.jstl-api/3.0.2)、[GlassFish JSTL 3.0.1](https://central.sonatype.com/artifact/org.glassfish.web/jakarta.servlet.jsp.jstl/3.0.1) | EPL-2.0、条件付きGPL-2.0 with Classpath Exception、配布物ごとの原文・例外の適用範囲を要確認 |
| 旧系画面 | [WebJars npm jQuery 3.7.1](https://central.sonatype.com/artifact/org.webjars.npm/jquery/3.7.1) | MIT |
| DB | PostgreSQL Global Development Group [PostgreSQL 17.9](https://www.postgresql.org/docs/release/17.9/)、[JDBC 42.7.11](https://central.sonatype.com/artifact/org.postgresql/postgresql/42.7.11) | PostgreSQL License、BSD-2-Clause |
| UIビルド環境 | Node.js 24.22.3（既存実測）、[npm CLI 11.8.0](https://github.com/npm/cli/releases/tag/v11.8.0) | MITおよび同梱物、npm CLIはArtistic-2.0 |
| UI本体 | Vue.js [Vue 3.5.35](https://github.com/vuejs/core/blob/v3.5.35/packages/vue/package.json) | MIT |
| 型検査 | Microsoft [TypeScript 5.9.3](https://github.com/microsoft/TypeScript/blob/v5.9.3/package.json)、Vue.js [vue-tsc 3.2.5](https://github.com/vuejs/language-tools/blob/v3.2.5/packages/tsc/package.json) | Apache-2.0、MIT |
| UI生成 | Vite [7.3.5](https://github.com/vitejs/vite/blob/v7.3.5/packages/vite/package.json)、[@vitejs/plugin-vue 6.0.5](https://github.com/vitejs/vite-plugin-vue/blob/plugin-vue%406.0.5/packages/plugin-vue/package.json) | MIT |

**未確定の範囲**　親POM、ライフサイクルにより追加されるプラグインと推移依存、WebJar同梱物、Vueコンパイラー、型検査ツール、Rollup・esbuild等のOS・CPU別配布物を含む全解決結果は未取得です。npmのロックファイルも未生成です。既存の承認済み依存一式がない場合は、許可された依存一覧・ロック・取得先を確認し、新規取得の範囲を人間に提示して保留します。代替手段は [Node.jsの合成モデル](README.md) です。

## 検証手順

1. リポジトリのルートで `node --test test/build.test.mjs` を実行すると、既存ソースが対象に含まれること、設定上のSQL初期化・ジョブの無効化、画面の接続先と出力先を確認できます。XML検査に既存のxmllintを使える場合は `xmllint --nonet --noout lab/legacy/pom.xml lab/modern/pom.xml` を実行します。
2. 以下のコマンドは、許可済みツールと全依存・プラグインがローカルにそろった隔離環境向けです。プロジェクトの未使用コピーで実行します。オフライン解決に失敗した場合は不足項目を記録します。UIは `lab/modern/node_modules` に承認済みの実体と実行用リンクがある前提です。

   ```sh
   mvn -o -f lab/legacy/pom.xml clean package
   mvn -o -f lab/modern/pom.xml clean package
   npm --prefix lab/modern --offline --ignore-scripts run build
   mvn -o -f lab/modern/pom.xml -Pwith-ui clean package
   ```
3. `jar tf lab/legacy/target/legacy-members-0.1.0.war` で3クラス、JSP、WSDL、JSTL、jQueryのJARを点検します。WebJar中の `META-INF/resources/webjars/jquery/3.7.1/dist/jquery.min.js` とアプリ経由の応答も確認します。JSPのコンパイルと動作確認はTomcatでの初回表示まで保留します。
4. `jar tf lab/modern/target/modern-members-0.1.0.jar` で `BOOT-INF/classes/` 以下のアプリ、Controller、Batch、設定ファイルを確認します。UI同梱時は `static/index.html` と `static/assets/` も必須です。UI出力がない場合にMavenだけが成功しても同梱済みとは判定しません。
5. 実行時の接続設定は [旧系](legacy/application.properties)・[新系](modern/application.properties) 共通で `AISE_LAB_JDBC_URL`、`AISE_LAB_READ_USER`、`AISE_LAB_READ_PASSWORD` を管理された環境から注入します。例として接続先は `jdbc:postgresql://127.0.0.1:5432/aise_lab`、読み取り用ロールは `aise_lab_reader` とし、実パスワードはソース・ログ・引数に残しません。新系はループバックの8081番を使います。旧系は外部コンテナ側で公開先を限定します。
6. [Spring Boot設定](https://docs.spring.io/spring-boot/3.5/appendix/application-properties/index.html) の `spring.sql.init.mode=never`、`spring.batch.jdbc.initialize-schema=never`、`spring.batch.job.enabled=false` が上位設定で変更されていないことを確認します。起動に伴うDDLや自動ジョブ実行は想定しません。DB操作、専用バッチ権限、経路切替は別途承認後に [実構成向け検証手順](INTEGRATION.md) に従います。認証済みセッション供給と証跡収集は検証環境側の組み込みが必要です。
