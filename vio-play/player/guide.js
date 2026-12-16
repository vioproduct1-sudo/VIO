(function () {
  'use strict';
  var maximumBytes = 32 * 1024 * 1024;
  window.VIOGuide = {
    load: function (url, channels, onComplete, pastHours) {
      var request = new XMLHttpRequest();
      request.open('GET', url, true);
      request.responseType = 'arraybuffer';
      request.timeout = 35000;
      request.onprogress = function (event) {
        if (event.loaded > maximumBytes || event.total > maximumBytes) request.abort();
      };
      request.onload = function () {
        if (request.status < 200 || request.status >= 300 || !request.response || request.response.byteLength > maximumBytes) { onComplete(null); return; }
        function finish(rows) {
          onComplete(rows ? function (channel) {
            return Object.prototype.hasOwnProperty.call(rows, channel.id) ? rows[channel.id] : [];
          } : null);
        }
        try {
          if (pastHours && window.Worker) {
            var worker;
            try {
              worker = new Worker('guide-worker.js');
              worker.onmessage = function (event) { worker.terminate(); finish(event.data); };
              worker.onerror = function () {
                worker.terminate();
                window.parseVioGuide(request.response, channels, finish, pastHours);
              };
              worker.postMessage({buffer: request.response, channels: channels, pastHours: pastHours});
              return;
            } catch (error) { if (worker) worker.terminate(); }
          }
          window.parseVioGuide(request.response, channels, finish, pastHours);
        }
        catch (error) { finish(null); }
      };
      request.onerror = request.ontimeout = request.onabort = function () { onComplete(null); };
      try { request.send(); } catch (error) { onComplete(null); }
    }
  };
}());
