import { test, expect } from 'vitest';
const { execFile } = require("node:child_process");
const path = require("node:path");
const { setTimeout } = require("node:timers/promises");
const { promisify } = require("node:util");
const wt = require("../src");

const execFileAsync = promisify(execFile);

const twice = n => n * 2;
const twicePromise = n => Promise.resolve(n * 2);
function* twiceGenerator(num) {
  return yield twicePromise(num);
}
async function* twiceAsyncGenerator(num) {
  yield twicePromise(num);
}

// 全ての args を処理し、stop が出るまでのイベントを集める
function run(worker, count, argsList) {
  return new Promise((resolve) => {
    const ch = wt.createChannel(worker, count);
    const done = [];
    ch.on("done", (...args) => done.push(args));
    ch.on("stop", (...stopArgs) => resolve({ ch, done, stopArgs }));
    argsList.forEach((args) => ch.add(args));
  });
}

test("function", () => {
  return new Promise((resolve, reject) => {
    const ch = wt.createChannel(twice, 2);
    ch.on("done", (err, result) => {
      try {
        expect(err).toBeFalsy();
        expect(result).toBe(4);
        resolve();
      } catch (error) {
        reject(error);
      }
    });

    ch.on("error", err => {
      reject(err);
    });

    ch.add(2);
  });
});

test("stop", () => {
  const sampleChannel = wt.createChannel(twicePromise, 2);
  sampleChannel.stop();
});

test("promise", () => {
  return new Promise((resolve, reject) => {
    const ch = wt.createChannel(twicePromise, 2);
    ch.on("done", (err, result) => {
      try {
        expect(err).toBeFalsy();
        expect(result).toBe(4);
        resolve();
      } catch (error) {
        reject(error);
      }
    });

    ch.on("error", err => {
      reject(err);
    });

    ch.add(2);
  });
});

test("generator function", () => {
  const expected = expect.objectContaining({
    name: "TypeError",
    message: expect.stringContaining("async function"),
  });

  expect(() => wt.createChannel(twiceGenerator, 2)).toThrow(expected);
  expect(() => wt.createChannel(twiceGenerator.bind(null), 2)).toThrow(expected);
  expect(() => wt.createChannel(twiceAsyncGenerator, 2)).toThrow(expected);
});

test("async function", async () => {
  const { done } = await run(async (n) => n * 2, 2, [2]);

  expect(done).toEqual([[null, 4]]);
});

test.each([
  [
    "throw",
    (n) => {
      if (n === 1) throw new Error("boom");
      return n * 2;
    },
  ],
  [
    "reject",
    (n) => (n === 1 ? Promise.reject(new Error("boom")) : twicePromise(n)),
  ],
])("worker failure: %s", async (_, worker) => {
  const { ch, done, stopArgs } = await run(worker, 1, [1, 2, 3]);

  expect(done).toEqual([
    [new Error("boom"), undefined],
    [null, 4],
    [null, 6],
  ]);
  expect(stopArgs).toEqual([]);
  expect(ch.executionCount).toBe(0);
});

test("runs at most count workers at the same time", async () => {
  let running = 0;
  let max = 0;
  const worker = async (n) => {
    max = Math.max(max, ++running);
    await setTimeout(5);
    running--;
    return n;
  };
  const { done } = await run(worker, 3, [1, 2, 3, 4, 5, 6, 7]);

  expect(max).toBe(3);
  expect(done).toHaveLength(7);
});

// リスナーの例外は未処理の rejection になり、テストランナー自体を失敗させるため、
// 別プロセスで実行する
test.each(["ok", "ng"])("done listener throws: worker %s", async (kind) => {
  const script = `
    const wt = require("./src");
    const log = { done: [], unhandled: [], stop: 0 };
    process.on("unhandledRejection", (e) => log.unhandled.push(e.message));
    const ch = wt.createChannel((n) => {
      if (${kind === "ng"}) throw new Error("worker" + n);
      return n;
    }, 1);
    ch.on("done", (err, value) => {
      log.done.push(err ? err.message : value);
      if (log.done.length === 1) throw new Error("listener");
    });
    ch.on("stop", () => {
      log.stop++;
      setImmediate(() => {
        console.log(JSON.stringify(log));
        process.exit();
      });
    });
    ch.add(1);
    ch.add(2);
  `;
  const { stdout } = await execFileAsync(process.execPath, ["-e", script], {
    cwd: path.join(__dirname, ".."),
    timeout: 4000,
  });

  expect(JSON.parse(stdout)).toEqual({
    done: kind === "ng" ? ["worker1", "worker2"] : [1, 2],
    unhandled: ["listener"],
    stop: 1,
  });
});
