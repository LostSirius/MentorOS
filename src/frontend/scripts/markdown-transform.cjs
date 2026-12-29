// Jest equivalent of the server's webpack asset/source rule.
module.exports = {
  process(source) {
    return { code: "module.exports = " + JSON.stringify(source) }
  }
}
