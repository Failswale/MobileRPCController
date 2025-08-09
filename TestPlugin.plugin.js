module.exports = class TestPlugin {
  start() { console.log("TestPlugin started"); }
  stop() { console.log("TestPlugin stopped"); }
  getName() { return "TestPlugin"; }
  getVersion() { return "0.0.1"; }
  getAuthor() { return "You"; }
  getDescription() { return "Minimal plugin test"; }
};
