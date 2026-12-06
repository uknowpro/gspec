mergeInto(LibraryManager.library, {
  GSpec_Plan: function (payload, options) {
    var planner = globalThis.GSpecRuntime;
    var result = planner && planner.planEngineJSON
      ? planner.planEngineJSON(UTF8ToString(payload), UTF8ToString(options))
      : '{"error":"Load the GSpec runtime module before planning."}';
    var size = lengthBytesUTF8(result) + 1;
    var bytes = _malloc(size);
    stringToUTF8(result, bytes, size);
    return bytes;
  },
});
