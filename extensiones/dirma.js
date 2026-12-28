var BASE = (CONFIG.base || "").replace(/\/+$/, "");

function clean(s) { return util.htmlDecode(String(s || "")).replace(/^\s+|\s+$/g, ""); }
function trim(s) { return String(s || "").replace(/^\s+|\s+$/g, ""); }

function get(url, headers) {
  var h = http.get(url, headers || {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "es-MX,es;q=0.9,en;q=0.8",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  });
  if (!h) throw new Error("Sin respuesta (HTTP " + http.status() + ") de " + url);
  return h;
}

function post(url, body, headers) {
  var h = http.post(url, body, headers || {
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "Origin": BASE,
    "Referer": BASE + "/",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  });
  if (!h) throw new Error("Sin respuesta POST (HTTP " + http.status() + ") de " + url);
  return h;
}

function decodeUrl(u) {
  return String(u || "")
    .replace(/&#0*38;/g, "&")
    .replace(/&amp;/g, "&")
    .replace(/&#0*39;/g, "'")
    .replace(/&quot;/g, '"');
}

function abs(u) {
  u = decodeUrl(u).trim();
  if (!u) return "";
  if (u.indexOf("http://") === 0 || u.indexOf("https://") === 0) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return BASE + u;
  return BASE + "/" + u;
}

function isMovie(url) { return url.indexOf("pelicula") !== -1; }
function kindOf(url) { return isMovie(url) ? "movie" : "serie"; }

function getImage(block) {
  var m;
  m = /<img[^>]+data-src="([^"]+)"/.exec(block);
  if (m && m[1] && m[1].indexOf("data:") !== 0) return abs(m[1]);
  m = /<img[^>]+data-lazy-src="([^"]+)"/.exec(block);
  if (m && m[1] && m[1].indexOf("data:") !== 0) return abs(m[1]);
  m = /<img[^>]+src="([^"]+)"/.exec(block);
  if (m && m[1] && m[1].indexOf("data:") !== 0) return abs(m[1]);
  return "";
}

function parseCards(html) {
  var out = [], m;
  var reArticle = /<article[^>]*class="[^"]*post[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
  while ((m = reArticle.exec(html)) !== null) {
    var block = m[1];
    var tm = /<[^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/.exec(block);
    var hm = /<a[^>]*class="[^"]*lnk-blk[^"]*"[^>]*href="([^"]+)"/.exec(block);
    if (!hm) hm = /<a[^>]*href="([^"]+)"[^>]*class="[^"]*lnk-blk[^"]*"/.exec(block);
    if (!tm || !hm) continue;

    var href = abs(hm[1]);
    var title = clean(tm[1].replace(/<[^>]+>/g, ""));
    var image = getImage(block);

    out.push({
      url: href,
      image: image,
      title: title,
      type: isMovie(href) ? "Película" : "Serie",
      kind: kindOf(href)
    });
  }
  return out;
}

function list(page) {
  page = page || 1;
  var url = page === 1
    ? BASE + "/cartelera-peliculas/"
    : BASE + "/cartelera-peliculas/page/" + page + "/";
  var html = get(url);
  return parseCards(html);
}

function search(query, page) {
  page = page || 1;
  var url = BASE + (page > 1 ? "/page/" + page + "/" : "/") + "?s=" + encodeURIComponent(query);
  var html;
  try {
    html = get(url);
  } catch (e) {
    if (page > 1) return []; // no hay más páginas
    throw e;
  }
  // Desde #aa-movies hasta el final del contenido principal
  var start = html.indexOf('id="aa-movies"');
  if (start >= 0) {
    var end = html.indexOf("</main>", start);
    html = html.substring(start, end > 0 ? end : html.length);
  }
  return parseCards(html);
}

function detail(pageUrl) {
  var html = get(pageUrl);
  var d = {}, m;
  var movie = isMovie(pageUrl);

  m = /<h1[^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/.exec(html);
  d.title = m ? clean(m[1].replace(/<[^>]+>/g, "")) : "";

  m = /<span[^>]*class="[^"]*year[^"]*"[^>]*>(\d{4})<\/span>/.exec(html);
  if (m) { d.year = m[1]; d.date = m[1]; }

  m = /<span[^>]*class="[^"]*duration[^"]*"[^>]*>(\d+)\s*min<\/span>/.exec(html);
  if (m) d.duration = parseInt(m[1], 10);

  var descBlock = /<div[^>]*class="[^"]*description[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(html);
  if (descBlock) {
    var ps = [], pm, pre = /<p[^>]*>([\s\S]*?)<\/p>/g;
    while ((pm = pre.exec(descBlock[1])) !== null) {
      var t = clean(pm[1].replace(/<[^>]+>/g, "")).trim();
      if (t) ps.push(t);
    }
    if (ps.length) d.synopsis = ps.join("\n\n");
  }

  var artM = /<article[^>]*class="[^"]*post[^"]*"[^>]*>([\s\S]*?)<\/article>/.exec(html);
  if (artM) {
    var posterBlock = /<div[^>]*class="[^"]*post-thumbnail[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(artM[1]);
    d.poster = posterBlock ? getImage(posterBlock[1]) : "";
  }
  if (!d.poster) d.poster = getImage(html);

  var bgM = /<div[^>]*class="[^"]*bghd[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(html);
  d.banner = bgM ? getImage(bgM[1]) : (d.poster || "");

  var genres = [], g;
  var gblock = /<span[^>]*class="[^"]*genres[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(html);
  if (gblock) {
    var gre = /<a[^>]*>([^<]+)<\/a>/g;
    while ((g = gre.exec(gblock[1])) !== null) genres.push(trim(g[1]));
  }
  if (genres.length) d.genres = genres.join(", ");

  if (movie) {
    d.isSeries = false;
    d.episodes = [{ url: pageUrl, title: "Película Completa" }];
    return d;
  }

  d.isSeries = true;

  var dataPost = null;
  var pm2 = /<li[^>]*class="[^"]*sel-temp[^"]*"[^>]*>[\s\S]*?<a[^>]+data-post="([^"]+)"/.exec(html);
  if (pm2) dataPost = pm2[1];

  var seasons = [], sm, sre = /<li[^>]*class="[^"]*sel-temp[^"]*"[^>]*>[\s\S]*?<a[^>]+data-season="(\d+)"/g;
  while ((sm = sre.exec(html)) !== null) seasons.push(sm[1]);

  var epsInHtml = [];
  var epBlockM = /<ul[^>]*id="episode_by_temp"[^>]*>([\s\S]*?)<\/ul>/.exec(html);
  if (epBlockM) {
    var ae, aeRe = /<article[^>]*class="[^"]*episodes[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
    while ((ae = aeRe.exec(epBlockM[1])) !== null) {
      var b = ae[1];
      var hm = /<a[^>]+href="([^"]+)"[^>]*class="[^"]*lnk-blk[^"]*"[^>]*>/.exec(b);
      var nm = /<span[^>]*class="[^"]*num-epi[^"]*"[^>]*>(\d+)x(\d+)<\/span>/.exec(b);
      var tt = /<h2[^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/.exec(b);
      if (!hm) continue;
      var sNum = nm ? parseInt(nm[1], 10) : 1;
      var eNum = nm ? parseInt(nm[2], 10) : (epsInHtml.length + 1);
      var title = tt ? clean(tt[1].replace(/<[^>]+>/g, "")) : ("Episodio " + eNum);
      epsInHtml.push({
        url: abs(hm[1]),
        title: title,
        image: getImage(b),
        number: String(eNum),
        season: String(sNum)
      });
    }
  }

  var seasonsOut = [];

  // Mismo formato que Delta: seasons [{ title, episodes }] y sin d.episodes
  if (seasons.length === 0 && epsInHtml.length > 0) seasons.push(epsInHtml[0].season);

  for (var s = 0; s < seasons.length; s++) {
    var seasonNum = seasons[s];
    var epList = [];

    var alreadyLoaded = false;
    for (var k = 0; k < epsInHtml.length; k++) {
      if (epsInHtml[k].season === seasonNum) { alreadyLoaded = true; break; }
    }

    if (alreadyLoaded) {
      for (var k2 = 0; k2 < epsInHtml.length; k2++) {
        if (epsInHtml[k2].season === seasonNum) epList.push(epsInHtml[k2]);
      }
    } else {
      var ajaxBody = "action=action_select_season&season=" + encodeURIComponent(seasonNum) + "&post=" + encodeURIComponent(dataPost || "");
      var resp = post(BASE + "/wp-admin/admin-ajax.php", ajaxBody, {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Origin": BASE,
        "Referer": pageUrl,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      });
      if (resp) {
        var ae2, aeRe2 = /<article[^>]*class="[^"]*episodes[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
        while ((ae2 = aeRe2.exec(resp)) !== null) {
          var b2 = ae2[1];
          var hm2 = /<a[^>]+href="([^"]+)"[^>]*class="[^"]*lnk-blk[^"]*"[^>]*>/.exec(b2);
          var nm2 = /<span[^>]*class="[^"]*num-epi[^"]*"[^>]*>(\d+)x(\d+)<\/span>/.exec(b2);
          var tt2 = /<h2[^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/.exec(b2);
          if (!hm2) continue;
          var sNum2 = nm2 ? parseInt(nm2[1], 10) : parseInt(seasonNum, 10);
          var eNum2 = nm2 ? parseInt(nm2[2], 10) : (epList.length + 1);
          var title2 = tt2 ? clean(tt2[1].replace(/<[^>]+>/g, "")) : ("Episodio " + eNum2);
          epList.push({
            url: abs(hm2[1]),
            title: title2,
            image: getImage(b2),
            number: String(eNum2),
            season: String(sNum2)
          });
        }
      }
    }

    epList.sort(function (a, b) { return parseInt(a.number, 10) - parseInt(b.number, 10); });
    var eps = [];
    for (var j = 0; j < epList.length; j++) {
      var e = epList[j];
      eps.push({ url: e.url, title: e.title, image: e.image || d.poster, season: e.season, episode: e.number });
    }
    if (eps.length) seasonsOut.push({ title: "Temporada " + seasonNum, episodes: eps });
  }

  d.seasons = seasonsOut;
  return d;
}

// Busca el .m3u8 en el HTML, desempaquetando eval(function(p,a,c,k,e,d)...) si hace falta
function findM3u8(html) {
  var re = /file\s*:\s*["'](https?:\/\/[^"']+\.m3u8[^"']*)/;
  var found = re.exec(html);
  if (found) return found[1];

  var packed = /\}\('([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/g, p;
  var chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  while ((p = packed.exec(html)) !== null) {
    var radix = parseInt(p[2], 10);
    var words = p[4].split("|");
    var code = p[1].replace(/\b\w+\b/g, function (w) {
      var n = 0;
      for (var i = 0; i < w.length; i++) {
        var d = chars.indexOf(w.charAt(i));
        if (d < 0 || d >= radix) return w;
        n = n * radix + d;
      }
      return words[n] ? words[n] : w;
    }).replace(/\\'/g, "'");
    found = re.exec(code);
    if (found) return found[1];
  }
  return "";
}

// El enlace se pide y se reproduce con el mismo User-Agent
var FASTREAM_UA = "Mozilla/5.0 (Linux; Android 13; SM-A037M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

// Lee el embed de fastream y devuelve el .m3u8 directo ("" si no lo encuentra)
function fastreamDirect(embed) {
  try {
    var page = embed;
    if (page.indexOf("emb.html") !== -1) {
      page = "https://fastream.to/embed-" + page.substring(page.lastIndexOf("/") + 1) + ".html";
    }
    var headers = {
      "User-Agent": FASTREAM_UA,
      "Referer": "https://fastream.to/",
      "Origin": "https://fastream.to"
    };
    var html = String(http.get(page, headers) || "");
    var url = findM3u8(html);
    if (url) return url;

    // Igual que Aniyomi: si hay formulario, enviarlo por POST
    var form = [], tag, reInput = /<input\b[^>]*>/g;
    while ((tag = reInput.exec(html)) !== null) {
      var name = /\sname=["']([^"']*)["']/.exec(tag[0]);
      var value = /\svalue=["']([^"']*)["']/.exec(tag[0]);
      if (name) form.push(encodeURIComponent(name[1]) + "=" + encodeURIComponent(value ? value[1] : ""));
    }
    if (form.length) {
      html = String(http.post(page, form.join("&"), {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": FASTREAM_UA,
        "Referer": "https://fastream.to/",
        "Origin": "https://fastream.to"
      }) || "");
      url = findM3u8(html);
      if (url) return url;
    }
    log("fastream: sin m3u8 en " + page);
  } catch (e) {
    log("fastream error: " + e);
  }
  return "";
}

function servers(pageUrl) {
  var html = get(pageUrl);
  var out = [];

  var blockM = /<aside[^>]*id="aa-options"[^>]*>([\s\S]*?)<\/aside>/.exec(html);
  if (!blockM) return out;
  var block = blockM[1];

  var langs = {};
  var lre = /<a[^>]+href="#options-(\d+)"[^>]*>[\s\S]*?<span[^>]*class="[^"]*server[^"]*"[^>]*>([\s\S]*?)<\/span>/g;
  var lm;
  while ((lm = lre.exec(html)) !== null) {
    langs[lm[1]] = clean(lm[2].replace(/<[^>]+>/g, "")).replace(/^-\s*/, "");
  }

  var divRe = /<div[^>]*class="[^"]*video[^"]*"[^>]*>([\s\S]*?)<\/div>/g;
  var dm;
  while ((dm = divRe.exec(block)) !== null) {
    var divBody = dm[1];
    var optM = /id="options-(\d+)"/.exec(dm[0]);
    var optIdx = optM ? optM[1] : null;

    var ifrM = /<iframe[^>]+data-src="([^"]+)"/.exec(divBody);
    if (!ifrM) ifrM = /<iframe[^>]+src="([^"]+)"/.exec(divBody);
    if (!ifrM) continue;

    var iframeUrl = abs(ifrM[1]);
    if (!iframeUrl) continue;

    try {
      var inner = get(iframeUrl, {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "es-MX,es;q=0.9,en;q=0.8",
        "Referer": pageUrl,
        "Sec-Fetch-Dest": "iframe",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "same-origin",
        "Upgrade-Insecure-Requests": "1",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      });

      var trueembedlink = null;

      var vm = /<div[^>]*class="[^"]*[Vv]ideo[^"]*"[^>]*>[\s\S]*?<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/.exec(inner);
      if (vm && vm[1]) trueembedlink = abs(vm[1]);

      if (!trueembedlink) {
        var fb = /<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/.exec(inner);
        if (fb && fb[1]) trueembedlink = abs(fb[1]);
      }

      if (!trueembedlink) {
        var rd = /(?:window\.)?location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/.exec(inner)
              || /location\.replace\(\s*['"]([^'"]+)['"]\s*\)/.exec(inner);
        if (rd && rd[1]) trueembedlink = abs(rd[1]);
      }

      if (!trueembedlink) {
        var domains = [
          "fastream\\.to", "filemoon", "streamwish", "vidhide", "voe\\.sx",
          "dood", "mixdrop", "streamtape", "vidoza", "upstream", "fembed",
          "ok\\.ru", "vimeo\\.com", "youtube\\.com", "embed\\."
        ];
        var dRe = new RegExp("https?:\\/\\/[^\"'\\s<>]+(?:" + domains.join("|") + ")[^\"'\\s<>]*", "i");
        var dm2 = dRe.exec(inner);
        if (dm2) trueembedlink = dm2[0];
      }

      if (!trueembedlink) {
        var anyUrl = /https?:\/\/[^"'\s<>]+/g;
        var um, candidates = [];
        while ((um = anyUrl.exec(inner)) !== null) {
          var u = um[0];
          if (u.indexOf("seriesmetro.net") === -1 &&
              u.indexOf("google") === -1 &&
              u.indexOf("w3.org") === -1 &&
              u.indexOf("cloudflare") === -1 &&
              u.indexOf("gstatic") === -1 &&
              u.indexOf("googleapis") === -1) {
            candidates.push(u);
          }
        }
        if (candidates.length > 0) {
          var embedCand = candidates.filter(function(c) {
            return /embed|player|stream|filemoon|vidhide|fastream/i.test(c);
          });
          trueembedlink = embedCand.length > 0 ? embedCand[0] : candidates[0];
        }
      }

      if (trueembedlink) {
        var lang = optIdx ? (langs[optIdx] || "") : "";
        var server = {
          url: trueembedlink,
          lang: lang || undefined,
          name: "SeriesMetro" + (lang ? " - " + lang : "")
        };

        // Fastream: entregar el .m3u8 directo; si falla, queda el embed
        if (false) { // la app saca el .m3u8 de fastream (Fastream.kt)
          var direct = fastreamDirect(trueembedlink);
          if (direct) {
            server.url = direct;
            server.referer = "https://fastream.to/"; // la app lee "referer", no "headers"
            server.headers = {
              "User-Agent": FASTREAM_UA,
              "Origin": "https://fastream.to"
            };
          }
        }

        out.push(server);
      } else {
        log("trembed sin URL (" + iframeUrl + "): " + inner.substring(0, 600));
      }
    } catch (e) {
      log("iframe error (" + iframeUrl + "): " + e);
    }
  }

  return out;
}
