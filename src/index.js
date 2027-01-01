"use strict";

const Channel = require("./channel");

module.exports = {
  createChannel,
};

function createChannel(worker, count) {
  if (isGeneratorFunction(worker)) {
    throw new TypeError(
      "Generator functions are not supported as a worker. Use an async function instead.",
    );
  }

  return new Channel(worker, count);
}

function isGeneratorFunction(fn) {
  const tag = Object.prototype.toString.call(fn);
  return (
    tag === "[object GeneratorFunction]" ||
    tag === "[object AsyncGeneratorFunction]"
  );
}
