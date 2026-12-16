'use strict';

importScripts('sax.js', 'pako_inflate.es5.min.js', 'guide-parser.js');

self.onmessage = function (event) {
  var job = event.data;
  self.parseVioGuide(job.buffer, job.channels, function (rows) {
    self.postMessage(rows);
  }, job.pastHours);
};
