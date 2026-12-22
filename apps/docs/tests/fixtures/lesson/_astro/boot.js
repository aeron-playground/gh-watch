import "./helper.js"; const go = () => Promise.all([import("./app.js"), import("./words.js")]); go();
