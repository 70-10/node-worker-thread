"use strict";

const EventEmitter = require("node:events");

class Channel extends EventEmitter {
  constructor(workerFn, workerMax) {
    super();
    this.worker = workerFn;
    this.workerMax = workerMax;
    this.requests = [];
    this.isRunning = true;
    this.executionCount = 0;
  }

  execute() {
    if (!this.isRunning) {
      return;
    }

    if (this.isBusy()) {
      setImmediate(() => this.execute());
      return;
    }

    if (this.requests.length > 0) {
      this.executionCount++;
      const task = this.requests.shift();
      // done のリスナーの例外で done を再度呼ばないよう、catch でつながない
      Promise.try(this.worker, task).then(
        (r) => this.done(null, r),
        (err) => this.done(err),
      );
    }

    if (this.executionCount <= 0) {
      this.stop();
      return;
    }

    setImmediate(() => this.execute());
  }

  isBusy() {
    return this.executionCount >= this.workerMax;
  }

  stop() {
    this.isRunning = false;
    this.emit("stop");
  }

  add(args) {
    this.isRunning = true;
    this.requests.push(args);
    setImmediate(() => this.execute());
  }

  done(err, value) {
    try {
      this.emit("done", err, value);
    } finally {
      this.executionCount--;
    }
  }
}

module.exports = Channel;
