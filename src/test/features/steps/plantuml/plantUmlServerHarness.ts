import { EventEmitter } from "events";
import * as http from "http";
import type { AddressInfo } from "net";
import * as net from "net";
import * as path from "path";
import { PassThrough } from "stream";
import {
  PlantUmlServer,
  type PlantUmlHttpResponse,
  type PlantUmlProcess,
  type PlantUmlRenderResult,
  type PlantUmlServerConfig,
} from "../../../../plantuml/plantUmlServer";

/** featureで扱うPlantUMLのサンプル図 */
export const SAMPLE_PLANTUML_CODE = "@startuml\nA -> B\n@enduml";

/** テスト用のホームディレクトリ */
export const FAKE_HOME_DIR = path.resolve("/home/plantuml-tester");

/** child_process.spawnの代わりに使う、PlantUMLサーバーの偽プロセス */
export class FakePlantUmlProcess extends EventEmitter implements PlantUmlProcess {
  readonly stderr = new PassThrough();
  killed = false;
  /** 終了した（ポートを手放した）か */
  closed = false;
  /** kill されてから終了するまでの時間（ミリ秒）。0なら直後に終了する */
  closeDelayMs = 0;

  constructor(
    readonly command: string,
    readonly args: string[]
  ) {
    super();
  }

  kill(): boolean {
    if (!this.killed) {
      this.killed = true;
      const close = (): void => {
        this.closed = true;
        this.emit("close", null);
      };
      if (this.closeDelayMs > 0) {
        setTimeout(close, this.closeDelayMs);
      } else {
        setImmediate(close);
      }
    }
    return true;
  }

  /** プロセスが自ら終了したことにする */
  exit(code: number, stderr?: string): void {
    if (stderr) {
      this.stderr.write(stderr);
    }
    setImmediate(() => {
      this.closed = true;
      this.emit("close", code);
    });
  }
}

/** 起動直後のプロセスの振る舞い */
type SpawnBehavior = { kind: "normal" } | { kind: "exit"; code: number; stderr: string };

/**
 * PlantUmlServerを差し替えた依存で動かすためのテスト用ハーネス。
 * シナリオごとに1つ作り、設定やプロセスの振る舞いを変えながら検証する。
 */
export class PlantUmlServerHarness {
  config: PlantUmlServerConfig = { jarPath: "", javaPath: "", port: 8888 };
  readonly existingFiles = new Set<string>();
  javaPath: string | null = null;
  ready = false;
  response: PlantUmlHttpResponse = { statusCode: 200, body: "" };
  /** trueのときは差し替えずに実際のHTTPリクエストを使う */
  useRealHttpRequest = false;
  /** trueのときは差し替えずに実際のポート確認を使う */
  useRealPortCheck = false;
  /** trueのときは、起動したプロセスが終了するまで、ポートを使用中として扱う */
  portBusyWhileProcessAlive = false;
  /** trueのときは応答を返さず、サーバーのプロセスが止められたら通信エラーにする */
  holdResponses = false;
  spawnBehavior: SpawnBehavior = { kind: "normal" };
  startupTimeoutMs = 200;
  readonly processes: FakePlantUmlProcess[] = [];
  readonly requestedUrls: string[] = [];
  result?: PlantUmlRenderResult;
  concurrentResults: PlantUmlRenderResult[] = [];
  /** 表示されたエラー通知（メッセージとボタン） */
  readonly notifications: { message: string; items: string[] }[] = [];
  /** 通知で利用者が選ぶボタン（undefinedなら閉じる） */
  notificationChoice: string | undefined;
  readonly openedSettings: string[] = [];

  private server?: PlantUmlServer;
  private readonly openedServers: net.Server[] = [];

  getServer(): PlantUmlServer {
    this.server ??= new PlantUmlServer({
      getConfig: () => ({ ...this.config }),
      existsSync: (filePath) => this.existingFiles.has(filePath),
      resolveJava: () => this.javaPath,
      homedir: () => FAKE_HOME_DIR,
      spawn: (command, args) => {
        const fakeProcess = new FakePlantUmlProcess(command, args);
        if (this.portBusyWhileProcessAlive) {
          fakeProcess.closeDelayMs = 30;
        }
        this.processes.push(fakeProcess);
        const behavior = this.spawnBehavior;
        if (behavior.kind === "exit") {
          fakeProcess.exit(behavior.code, behavior.stderr);
        }
        return fakeProcess;
      },
      isPortAvailable: this.useRealPortCheck
        ? undefined
        : () =>
            Promise.resolve(
              !this.portBusyWhileProcessAlive || this.processes.every((process) => process.closed)
            ),
      readinessProbe: () => Promise.resolve(this.ready),
      request: this.useRealHttpRequest
        ? undefined
        : (url) => {
            this.requestedUrls.push(url);
            return this.holdResponses
              ? this.respondUntilKilled(this.lastProcess())
              : Promise.resolve(this.response);
          },
      startupTimeoutMs: this.startupTimeoutMs,
      readinessIntervalMs: 10,
      requestTimeoutMs: 1_000,
      notificationUi: {
        showErrorMessage: (message, ...items) => {
          this.notifications.push({ message, items });
          return Promise.resolve(this.notificationChoice);
        },
        openSettings: (settingKey) => {
          this.openedSettings.push(settingKey);
        },
      },
    });
    return this.server;
  }

  async render(code: string = SAMPLE_PLANTUML_CODE): Promise<void> {
    this.result = await this.getServer().render(code);
  }

  /** 描画を要求し、プロセスが起動した直後（準備完了を待っている間）にサーバーを停止する */
  async renderAndStopDuringStartup(): Promise<void> {
    const server = this.getServer();
    const rendering = server.render(SAMPLE_PLANTUML_CODE);
    while (this.processes.length === 0) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    server.stop();
    // 停止しても起動待ちの上限まで待ち続ける場合は、失敗にする
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error("停止したあとも、PlantUMLサーバーの起動待ちが終わりません"));
      }, 2_000);
    });
    try {
      this.result = await Promise.race([rendering, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private respondUntilKilled(target: FakePlantUmlProcess): Promise<PlantUmlHttpResponse> {
    return new Promise((_resolve, reject) => {
      target.once("close", () => {
        reject(new Error("socket hang up"));
      });
    });
  }

  /** 描画の応答を待っている間に、設定を変えて別の描画を要求する */
  async renderWhileReconfiguring(jarPath: string): Promise<void> {
    const server = this.getServer();
    this.holdResponses = true;
    const first = server.render(SAMPLE_PLANTUML_CODE);
    while (this.requestedUrls.length === 0) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    this.holdResponses = false;
    this.config.jarPath = jarPath;
    this.concurrentResults = await Promise.all([first, server.render(SAMPLE_PLANTUML_CODE)]);
  }

  /** 設定の変更後の描画が、前のプロセスの終了を待っている間に、終了処理をする */
  async renderAndDisposeWhileClosing(): Promise<void> {
    const server = this.getServer();
    const rendering = server.render(SAMPLE_PLANTUML_CODE);
    server.dispose();
    this.result = await rendering;
  }

  get isServerRunning(): boolean {
    return this.getServer().isRunning;
  }

  /** プロセスの起動引数に指定されたポート */
  launchedPort(): number {
    const argument = this.lastProcess().args.find((arg) => arg.startsWith("-picoweb:"));
    return Number(argument?.slice("-picoweb:".length));
  }

  lastProcess(): FakePlantUmlProcess {
    const last = this.processes.at(-1);
    if (!last) {
      throw new Error("PlantUMLサーバーのプロセスが1回も起動されていません");
    }
    return last;
  }

  /** localhostの空いているポートで待ち受け、そのポート番号を返す */
  async listenOnFreePort(server: net.Server): Promise<number> {
    this.openedServers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
    return (server.address() as AddressInfo).port;
  }

  /**
   * SVGを返すHTTPスタブを起動し、ポート設定をそのポートにする。
   * 本文はUTF-8の1バイトずつ、間隔を空けて書き込む（チャンクの境界でマルチバイト文字を分割する）。
   */
  async startHttpStubSplittingBytes(svg: string): Promise<void> {
    const bytes = Buffer.from(svg, "utf8");
    const stub = http.createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "image/svg+xml" });
      let index = 0;
      const writeNext = (): void => {
        if (index >= bytes.length) {
          response.end();
          return;
        }
        response.write(bytes.subarray(index, index + 1));
        index++;
        setTimeout(writeNext, 1);
      };
      writeNext();
    });
    this.useRealHttpRequest = true;
    this.ready = true;
    this.config.port = await this.listenOnFreePort(stub);
  }

  /** 他のプロセスがポートを使用している状態にし、ポート設定をそのポートにする */
  async occupyConfiguredPort(): Promise<void> {
    this.useRealPortCheck = true;
    this.config.port = await this.listenOnFreePort(net.createServer((socket) => socket.end()));
  }

  async dispose(): Promise<void> {
    this.server?.stop();
    await Promise.all(
      this.openedServers.map(
        (server) =>
          new Promise<void>((resolve) =>
            server.close(() => {
              resolve();
            })
          )
      )
    );
  }
}
