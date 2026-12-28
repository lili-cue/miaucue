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
    "X-Requested-With": "XMLHttpRequest",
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
    if (page > 1) return [];
    throw e;
  }
  var start = html.indexOf('id="aa-movies"');
  if (start >= 0) {
    var end = html.indexOf("</main>", start);
    html = html.substring(start, end > 0 ? end : html.length);
  }
  return parseCards(html);
}

// ============================================================================
// DETAIL — estilo Delta: separa temporadas correctamente
// ============================================================================
function detail(pageUrl) {
  var html = get(pageUrl);
  var d = {}, m;
  var movie = isMovie(pageUrl);

  // --- Metadatos básicos ---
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

  // --- Poster y banner ---
  var artM = /<article[^>]*class="[^"]*post[^"]*"[^>]*>([\s\S]*?)<\/article>/.exec(html);
  if (artM) {
    var posterBlock = /<div[^>]*class="[^"]*post-thumbnail[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(artM[1]);
    d.poster = posterBlock ? getImage(posterBlock[1]) : "";
  }
  if (!d.poster) d.poster = getImage(html);

  var bgM = /<div[^>]*class="[^"]*bghd[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(html);
  d.banner = bgM ? getImage(bgM[1]) : (d.poster || "");

  // --- Géneros ---
  var genres = [], g;
  var gblock = /<span[^>]*class="[^"]*genres[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(html);
  if (gblock) {
    var gre = /<a[^>]*>([^<]+)<\/a>/g;
    while ((g = gre.exec(gblock[1])) !== null) genres.push(trim(g[1]));
  }
  if (genres.length) d.genres = genres.join(", ");

  // --- Película ---
  if (movie) {
    d.isSeries = false;
    d.episodes = [{ url: pageUrl, title: "Película Completa" }];
    return d;
  }

  // ==========================================================================
  // SERIE — aquí está el fix principal (estilo Delta)
  // ==========================================================================
  d.isSeries = true;

  // 1) Slug de la serie: /serie/el-nuevo-empleado/ -> "el-nuevo-empleado"
  var slug = "";
  var slugM = /\/serie\/([^\/?#]+)/.exec(pageUrl);
  if (slugM) slug = slugM[1];

  // 2) Temporadas: leer todos los data-season y deduplicar/ordenar
  var seasons = [], tm, sre = /data-season="(\d+)"/g;
  while ((tm = sre.exec(html)) !== null) {
    if (seasons.indexOf(tm[1]) === -1) seasons.push(tm[1]);
  }
  seasons.sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });

  // 3) data-post (ID de la serie para el AJAX)
  var dataPost = null;
  var dpm = /data-post="(\d+)"/.exec(html);
  if (dpm) dataPost = dpm[1];

  // 4) Parser de episodios (sirve para HTML inicial y para respuesta AJAX)
  function parseEpisodes(src, defaultSeason) {
    var list = [];
    var ae, aeRe = /<article[^>]*class="[^"]*episodes[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
    while ((ae = aeRe.exec(src)) !== null) {
      var b = ae[1];

      var hm = /<a[^>]+href="([^"]+)"[^>]*class="[^"]*lnk-blk[^"]*"[^>]*>/.exec(b)
            || /<a[^>]+class="[^"]*lnk-blk[^"]*"[^>]*href="([^"]+)"/.exec(b);

      var nm = /<span[^>]*class="[^"]*num-epi[^"]*"[^>]*>(\d+)x(\d+)<\/span>/.exec(b);
      var tt = /<h2[^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/.exec(b);

      if (!hm && !nm) continue;

      var sNum = nm ? nm[1] : (defaultSeason || "1");
      var eNum = nm ? nm[2] : null;

      // URL: del href, o construida con el patrón de SeriesMetro (estilo Delta)
      var url;
      if (hm && hm[1]) {
        url = abs(hm[1]);
      } else if (slug && eNum) {
        url = BASE + "/capitulo/" + slug + "-temporada-" + sNum + "-capitulo-" + eNum + "/";
      } else {
        continue;
      }

      list.push({
        url: url,
        title: tt ? clean(tt[1].replace(/<[^>]+>/g, "")) : ("Temporada " + sNum + " Capitulo " + (eNum || "?")),
        image: getImage(b) || d.poster || "",
        season: String(sNum),
        episode: String(eNum || (list.length + 1))
      });
    }
    return list;
  }

  // 5) Episodios del HTML inicial (normalmente temporada 1)
  var epsInHtml = parseEpisodes(html, seasons[0] || "1");

  // 6) Recorrer todas las temporadas
  var seasonsOut = [];

  for (var s = 0; s < seasons.length; s++) {
    var seasonNum = String(seasons[s]);
    var epList = [];

    // 6a) Buscar en el HTML inicial
    for (var k = 0; k < epsInHtml.length; k++) {
      if (String(epsInHtml[k].season) === seasonNum) epList.push(epsInHtml[k]);
    }

    // 6b) Si no hay episodios de esta temporada en el HTML, pedir por AJAX
    if (epList.length === 0 && dataPost) {
      var ajaxBody = "action=action_select_season"
                   + "&season=" + encodeURIComponent(seasonNum)
                   + "&post=" + encodeURIComponent(dataPost);

      var resp = "";
      try {
        resp = post(BASE + "/wp-admin/admin-ajax.php", ajaxBody, {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
          "Origin": BASE,
          "Referer": pageUrl,
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        });
      } catch (e) {
        log("AJAX temporada " + seasonNum + ": " + e);
      }

      if (resp) {
        // Algunos temas devuelven JSON con {html:"..."}; otros HTML plano.
        var ajaxHtml = resp;
        var trimmed = resp.replace(/^\s+|\s+$/g, "");
        if (trimmed.charAt(0) === "{" || trimmed.charAt(0) === "[") {
          try {
            var j = JSON.parse(trimmed);
            if (j && typeof j.html === "string") ajaxHtml = j.html;
            else if (j && typeof j.data === "string") ajaxHtml = j.data;
          } catch (e2) { /* no era JSON, usar tal cual */ }
        }

        var parsed = parseEpisodes(ajaxHtml, seasonNum);
        for (var p = 0; p < parsed.length; p++) {
          parsed[p].season = seasonNum;
          epList.push(parsed[p]);
        }

        // Diagnóstico
        if (parsed.length === 0) {
          log("AJAX season " + seasonNum + " devolvió HTML sin episodios parseables (len=" + resp.length + ")");
        }
      } else {
        log("AJAX season " + seasonNum + " respuesta vacía");
      }
    }

    // 6c) Ordenar por número de episodio
    epList.sort(function (a, b) {
      return parseInt(a.episode || "0", 10) - parseInt(b.episode || "0", 10);
    });

    // 6d) Normalizar salida
    var eps = [];
    for (var j2 = 0; j2 < epList.length; j2++) {
      var e = epList[j2];
      eps.push({
        url: e.url,
        title: e.title,
        image: e.image || d.poster || "",
        season: seasonNum,
        episode: String(e.episode)
      });
    }

    if (eps.length) {
      seasonsOut.push({ title: "Temporada " + seasonNum, episodes: eps });
    } else {
      log("Temporada " + seasonNum + " sin episodios (dataPost=" + dataPost + ")");
    }
  }

  d.seasons = seasonsOut;
  return d;
}

// ============================================================================
// PLAYER / SERVERS — igual que antes (sin cambios necesarios)
// ============================================================================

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
        var dd = chars.indexOf(w.charAt(i));
        if (dd < 0 || dd >= radix) return w;
        n = n * radix + dd;
      }
      return words[n] ? words[n] : w;
    }).replace(/\\'/g, "'");
    found = re.exec(code);
    if (found) return found[1];
  }
  return "";
}

var FASTREAM_UA = "Mozilla/5.0 (Linux; Android 13; SM-A037M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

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
          var embedCand = candidates.filter(function (c) {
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

        if (false) {
          var direct = fastreamDirect(trueembedlink);
          if (direct) {
            server.url = direct;
            server.referer = "https://fastream.to/";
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
