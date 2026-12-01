// video-dongpiandi Widget - 懂片帝
// ========== 依赖 ==========

var _r = require('../lib/response');
var success = _r.success;
var err = _r.err;
var pageResult = _r.pageResult;

var CryptoJS = require('../lib/crypto-js');

// ========== 常量配置 ==========

var BASE_URL = "https://dongpian17.com";
var SIGN_SECRET = "8b9a908a05eac640e1ee06f52acaa741bfe4ba9e004eeffdbeb635e532e06666";
var CLIENT_NAME = "movie-search-frontend";
var CLIENT_VERSION = "1.0.0";
var BUILD_VERSION = "dongpiandi-v2026.09.15.3-774bcc0013f5-web";
var PROTOCOL_VERSION = "2026-07-05.library-v2.playback-v1";
var USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

var SectionParams = {
  "feed_sec_everyone_watching": "sort=trending&window=day",
  "feed_sec_hot_tv_korean": "hot_list_key=tv_korean",
  "feed_sec_hot_tv_japanese": "hot_list_key=tv_japanese",
  "feed_sec_hot_tv_american": "hot_list_key=tv_american",
  "feed_sec_hot_tv_domestic": "hot_list_key=tv_domestic",
  "feed_sec_hot_movie_high_score": "hot_list_key=movie_high_score",
  "feed_sec_hot_movie_hot": "hot_list_key=movie_hot",
  "feed_sec_hot_movie_nowplaying": "hot_list_key=movie_nowplaying"
};

var KindAliases = {
  "movie": "movie",
  "series": "series",
  "tv": "series",
  "anime": "anime",
  "cartoon": "anime",
  "variety": "variety",
  "documentary": "documentary",
  "short_drama": "short_drama",
  "short": "short_drama"
};

// ========== 工具函数 ==========

function randomHex(bytes) {
  var hex = "";
  for (var i = 0; i < bytes; i++) {
    var b = Math.floor(Math.random() * 256).toString(16);
    hex += (b.length === 1 ? "0" + b : b);
  }
  return hex;
}

async function requestApi(pathAndQuery, method, body) {
  method = (method || "GET").toUpperCase();
  var timestamp = String(Date.now());
  var nonce = randomHex(16);
  var signStr = method + "\n" + pathAndQuery + "\n" + timestamp + "\n" + nonce;
  var signature = CryptoJS.HmacSHA256(signStr, SIGN_SECRET).toString(CryptoJS.enc.Hex);

  var headers = {
    "User-Agent": USER_AGENT,
    "x-ai-movie-client-name": CLIENT_NAME,
    "x-ai-movie-client-version": CLIENT_VERSION,
    "x-ai-movie-build-version": BUILD_VERSION,
    "x-ai-movie-protocol-version": PROTOCOL_VERSION,
    "x-ai-movie-timestamp": timestamp,
    "x-ai-movie-nonce": nonce,
    "x-ai-movie-signature": signature,
    "Accept": "application/json"
  };

  var fetchOpts = {
    method: method,
    headers: headers
  };
  if (body) {
    headers["Content-Type"] = "application/json";
    fetchOpts.body = JSON.stringify(body);
  }

  var response = await fetch(BASE_URL + pathAndQuery, fetchOpts);

  if (!response.ok) {
    var text = await response.text().catch(function () { return ""; });
    throw new Error("HTTP " + response.status + " " + text);
  }

  return await response.json();
}

function mapCard(item, isShort) {
  var remarks = item.remarks || "";
  if (!remarks && item.year) {
    remarks = String(item.year);
  }
  var isPortrait = isShort || item.kind === "short_drama" || item.kind === "short";
  return {
    vod_id: String(item.id || ""),
    vod_name: String(item.title || ""),
    vod_pic: String(item.poster_url || item.backdrop_url || item.carousel_url || ""),
    vod_remarks: remarks,
    orientation: isPortrait ? "portrait" : undefined,
    is_portrait: isPortrait ? true : undefined
  };
}

// ========== API 实现 ==========

async function home() {
  try {
    var data = await requestApi("/v1/feed/home");
    var sections = (data && data.sections) || [];
    var result = [];

    if (Array.isArray(sections)) {
      for (var i = 0; i < sections.length; i++) {
        var sec = sections[i];
        if (Array.isArray(sec.cards) && sec.cards.length > 0) {
          result.push({
            type_id: String(sec.id || ""),
            type_name: String(sec.title || ""),
            vod_list: sec.cards.map(mapCard)
          });
        }
      }
    }

    if (!result.length) {
      // 备用分类列表
      var defaultKinds = [
        { id: "movie", name: "电影" },
        { id: "series", name: "电视剧" },
        { id: "anime", name: "动漫" },
        { id: "short_drama", name: "短剧" }
      ];
      for (var j = 0; j < defaultKinds.length; j++) {
        var k = defaultKinds[j];
        var isShort = (k.id === "short_drama" || k.id === "short");
        var catRes = await requestApi("/v1/browse/catalog?kind=" + k.id + "&page=1&limit=12");
        if (catRes && Array.isArray(catRes.cards) && catRes.cards.length > 0) {
          result.push({
            type_id: k.id,
            type_name: k.name,
            orientation: isShort ? "portrait" : undefined,
            is_portrait: isShort ? true : undefined,
            vod_list: catRes.cards.map(function(c) { return mapCard(c, isShort); })
          });
        }
      }
    }

    return success(result);
  } catch (e) {
    console.error("[dongpiandi home]", e.message || e);
    return err("[home] " + (e.message || e));
  }
}

async function list(typeId, page) {
  try {
    page = Number(page) || 1;
    var limit = 20;
    var query = "";

    if (SectionParams[typeId]) {
      query = SectionParams[typeId];
    } else if (KindAliases[typeId]) {
      query = "kind=" + encodeURIComponent(KindAliases[typeId]);
    } else if (typeId && (typeId.indexOf("=") > -1 || typeId.indexOf("&") > -1)) {
      query = typeId;
    } else if (typeId && typeId !== "all") {
      query = "kind=" + encodeURIComponent(typeId);
    }

    var path = "/v1/browse/catalog?" + (query ? query + "&" : "") + "page=" + page + "&limit=" + limit;
    var data = await requestApi(path);

    var isShort = (typeId === "short_drama" || typeId === "short" || KindAliases[typeId] === "short_drama");
    var total = (data.pagination && (data.pagination.total || data.pagination.total_count)) || 1000;
    var pageLimit = (data.pagination && data.pagination.limit) || limit;
    var pages = Math.ceil(total / pageLimit) || 1;
    var cards = (data.cards || []).map(function(c) { return mapCard(c, isShort); });

    return pageResult(page, pages, cards, total);
  } catch (e) {
    console.error("[dongpiandi list]", e.message || e);
    return err("[list] " + (e.message || e));
  }
}

async function search(keyword, page) {
  try {
    page = Number(page) || 1;
    var limit = 20;
    var path = "/v1/browse/catalog?q=" + encodeURIComponent(keyword || "") + "&page=" + page + "&limit=" + limit;
    var data = await requestApi(path);

    var total = (data.pagination && (data.pagination.total || data.pagination.total_count)) || (data.cards ? data.cards.length : 0);
    var pageLimit = (data.pagination && data.pagination.limit) || limit;
    var pages = Math.ceil(total / pageLimit) || 1;
    var cards = (data.cards || []).map(mapCard);

    return pageResult(page, pages, cards, total);
  } catch (e) {
    console.error("[dongpiandi search]", e.message || e);
    return err("[search] " + (e.message || e));
  }
}

async function detail(params) {
  try {
    var vodId = (params && (params.vod_id || params.id)) || "";
    if (!vodId) return err("Missing vod_id");

    var path = "/v1/catalog/" + encodeURIComponent(vodId);
    var data = await requestApi(path);

    var episodes = [];
    if (Array.isArray(data.episodes) && data.episodes.length > 0) {
      for (var i = 0; i < data.episodes.length; i++) {
        var ep = data.episodes[i];
        episodes.push({
          name: ep.title || ("第" + (ep.number || (i + 1)) + "集"),
          nid: ep.token || ep.id
        });
      }
    } else if (Array.isArray(data.playback_groups) && data.playback_groups.length > 0) {
      for (var g = 0; g < data.playback_groups.length; g++) {
        var group = data.playback_groups[g];
        if (Array.isArray(group.episodes) && group.episodes.length > 0) {
          for (var k = 0; k < group.episodes.length; k++) {
            var gEp = group.episodes[k];
            episodes.push({
              name: gEp.title || ("第" + (gEp.number || (k + 1)) + "集"),
              nid: gEp.token || gEp.id
            });
          }
          break;
        }
      }
    }

    if (!episodes.length) {
      episodes.push({
        name: "正片",
        nid: vodId
      });
    }

    var isShort = (data.kind === "short_drama" || data.kind === "short" || (data.genres && data.genres.indexOf("短剧") !== -1));
    var result = {
      vod_id: String(data.id || vodId),
      vod_name: String(data.title || ""),
      vod_pic: String(data.poster_url || data.backdrop_url || data.carousel_url || ""),
      vod_remarks: String(data.remarks || ""),
      vod_year: String(data.year || ""),
      vod_area: String(data.area || ""),
      vod_lang: String(data.language || ""),
      vod_actor: Array.isArray(data.actors) ? data.actors.join(", ") : "",
      vod_director: Array.isArray(data.directors) ? data.directors.join(", ") : "",
      vod_class: Array.isArray(data.genres) ? data.genres.join(", ") : "",
      vod_content: String(data.description || ""),
      orientation: isShort ? "portrait" : undefined,
      is_portrait: isShort ? true : undefined,
      episodes: episodes
    };

    return success(result);
  } catch (e) {
    console.error("[dongpiandi detail]", e.message || e);
    return err("[detail] " + (e.message || e));
  }
}

async function play(params) {
  try {
    var nid = (params && (params.nid || params.url)) || "";
    if (!nid) return err("Missing play token/url");

    if (nid.indexOf("http://") === 0 || nid.indexOf("https://") === 0) {
      return success(nid);
    }

    var token = nid.replace(/\.m3u8$/iu, "");
    if (/^[a-f0-9]{20}$/iu.test(token)) {
      token = "YJ-" + token;
    }

    var playData = null;
    try {
      playData = await requestApi("/v1/playback/resolve/" + encodeURIComponent(token));
    } catch (e) {
      console.error("[dongpiandi play] resolve error:", e.message || e);
    }

    if (!playData) {
      throw new Error("播放解析失败: 未获取到线路信息");
    }

    var playUrl = "";
    var ticketToResolve = "";

    if (playData.url && playData.url.indexOf("http") === 0 && playData.url.indexOf("resolve://") !== 0) {
      playUrl = playData.url;
    } else if (playData.url && playData.url.indexOf("resolve://") === 0) {
      ticketToResolve = playData.url.substring(10).trim();
    }

    if (Array.isArray(playData.line_options)) {
      for (var j = 0; j < playData.line_options.length; j++) {
        var line = playData.line_options[j];
        if (line.selected) {
          if (line.url && line.url.indexOf("http") === 0) {
            playUrl = line.url;
            break;
          } else if (line.url && line.url.indexOf("resolve://") === 0) {
            ticketToResolve = line.url.substring(10).trim();
          }
        }
      }

      if (!playUrl && ticketToResolve) {
        try {
          var lineResolved = await requestApi("/v1/playback/resolve-line", "POST", { ticket: ticketToResolve });
          if (lineResolved && lineResolved.line && lineResolved.line.url && lineResolved.line.url.indexOf("http") === 0) {
            playUrl = lineResolved.line.url;
          }
        } catch (errResolve) {
          console.error("[dongpiandi play] resolve-line error:", errResolve.message || errResolve);
        }
      }

      if (!playUrl) {
        for (var k = 0; k < playData.line_options.length; k++) {
          var line2 = playData.line_options[k];
          if (line2.url && line2.url.indexOf("http") === 0) {
            playUrl = line2.url;
            break;
          }
        }
      }
    }

    if (!playUrl) {
      throw new Error("未找到有效播放地址");
    }

    return success(playUrl);
  } catch (e) {
    console.error("[dongpiandi play]", e.message || e);
    return err("[play] " + (e.message || e));
  }
}

// ========== 导出 ==========

module.exports = {
  home: home,
  list: list,
  search: search,
  detail: detail,
  play: play
};
