// video-ddys Widget - 低端影视
// ========== 依赖 ==========

var _r = require('../lib/response');
var success = _r.success;
var err = _r.err;
var pageResult = _r.pageResult;

var h = require('../lib/html');
var parseHTML = h.parseHTML;
var $ = h.$;
var $1 = h.$1;
var text = h.text;
var attr = h.attr;

var _http = require('../lib/http');

// ========== 配置 ==========

var BASE_URL = "https://ddys.io";
var client = _http.createClient(BASE_URL);

// ========== 页面解析 ==========

/**
 * 解析影片列表页（首页、分类页、搜索结果页）
 * 新版 ddys.io 使用 div.movie-card 卡片结构
 */
function parseMovieCards(htmlStr) {
  var doc = parseHTML(htmlStr);
  var cards = $('//div[contains(@class,"movie-card")]', doc.document);
  var vodList = [];

  for (var i = 0; i < cards.length; i++) {
    var card = cards[i];

    // 链接和标题
    var linkNode = $1('.//h3//a', card);
    if (!linkNode) continue;
    var vod_name = text(linkNode).trim();
    var vod_id = attr(linkNode, "href") || "";

    // 封面图
    var imgNode = $1('.//img', card);
    var vod_pic = imgNode ? (attr(imgNode, "src") || "") : "";

    // 信息（"2026 · 剧集"）
    var infoNodes = $('.//div[contains(@class,"text-xs") and contains(@class,"text-gray-500")]', card);
    var vod_remarks = "";
    for (var j = 0; j < infoNodes.length; j++) {
      var t = text(infoNodes[j]).trim();
      if (t && t.indexOf("在线") === -1 && t.indexOf("网盘") === -1) {
        vod_remarks = t;
        break;
      }
    }

    // 豆瓣评分（badge-top-right）
    var ratingNode = $1('.//div[contains(@class,"badge-top-right") and not(contains(@class,"badge-bottom"))]', card);
    var rating = ratingNode ? text(ratingNode).trim() : "";
    if (rating && vod_remarks) {
      vod_remarks = vod_remarks + " · " + rating;
    } else if (rating) {
      vod_remarks = rating;
    }

    if (vod_id) {
      vodList.push({
        vod_id: vod_id,
        vod_pic: vod_pic,
        vod_name: vod_name || "",
        vod_remarks: vod_remarks || ""
      });
    }
  }

  // 分页：查找 pagination
  var pages = 1;
  var paginationLinks = $('//a[contains(@class,"page-link") or contains(@class,"pagination")]', doc.document);
  if (paginationLinks.length === 0) {
    paginationLinks = $('//nav//a', doc.document);
  }
  for (var p = 0; p < paginationLinks.length; p++) {
    var href = attr(paginationLinks[p], "href") || "";
    var pageMatch = href.match(/[?&]page=(\d+)/);
    if (pageMatch) {
      var pn = Number(pageMatch[1]);
      if (pn > pages) pages = pn;
    }
  }

  return { list: vodList, pages: pages };
}

// ========== API 实现 ==========

async function home() {
  try {
    var categories = [
      { type_id: "/", type_name: "首页" },
      { type_id: "/movie", type_name: "电影" },
      { type_id: "/series", type_name: "剧集" },
      { type_id: "/variety", type_name: "综艺" },
      { type_id: "/anime", type_name: "动漫" }
    ];

    // 构建每个分类的加载 Promise
    function fetchCategory(cat) {
      return client.get(cat.type_id).then(function(catHtml) {
        var catData = parseMovieCards(catHtml);
        return { type_id: cat.type_id, type_name: cat.type_name, vod_list: catData.list };
      }).catch(function(catErr) {
        console.error("[home] fetch category " + cat.type_name + " failed:", catErr.message || catErr);
        return { type_id: cat.type_id, type_name: cat.type_name, vod_list: [] };
      });
    }

    // Promise.all: 所有分类同时发起请求，真正并发
    var promises = [];
    for (var i = 0; i < categories.length; i++) {
      promises.push(fetchCategory(categories[i]));
    }
    var result = await Promise.all(promises);

    return success(result);
  } catch (e) {
    console.error("[home]", e.message || e);
    return err("[home] " + (e.message || e));
  }
}

async function list(typeId, page) {
  try {
    if (!page) page = 1;
    var url = typeId;
    if (page > 1) {
      url += (url.indexOf("?") > -1 ? "&" : "?") + "page=" + page;
    }
    var htmlStr = await client.get(url);
    var data = parseMovieCards(htmlStr);

    return pageResult(page, data.pages, data.list, data.pages * data.list.length);
  } catch (e) {
    console.error("[list]", e.message || e);
    return err("[list] " + (e.message || e));
  }
}

async function detail(params) {
  try {
    var vod_id = params.vod_id;
    var htmlStr = await client.get(vod_id);
    var doc = parseHTML(htmlStr);

    // 基本信息
    var titleNode = $1('//h1', doc.document);
    var vod_name = titleNode ? text(titleNode).trim() : "";
    var subTitleNode = $1('//h1//span', doc.document);
    var subTitle = subTitleNode ? text(subTitleNode).trim() : "";
    if (subTitle && vod_name.indexOf(subTitle) > -1) {
      vod_name = vod_name.replace(subTitle, "").trim();
    }

    // 封面图
    var posterImg = $1('//div[contains(@class,"max-w-6xl")]//img[contains(@class,"object-cover")]', doc.document);
    var vod_pic = posterImg ? (attr(posterImg, "src") || "") : "";

    // 年份 · 地区 · 类型
    var infoNode = $1('//div[contains(@class,"max-w-6xl")]//div[contains(@class,"text-gray-600") and contains(@class,"mb-3")]', doc.document);
    var infoText = infoNode ? text(infoNode).trim() : "";
    var vod_year = "";
    var vod_area = "";
    var vod_class = "";
    if (infoText) {
      var parts = infoText.split(/\s*·\s*/);
      if (parts.length >= 1) vod_year = parts[0].trim();
      if (parts.length >= 2) vod_area = parts[1].trim();
      if (parts.length >= 3) vod_class = parts.slice(2).join(" / ").trim();
    }

    // 豆瓣评分
    var ratingNode = $1('//span[contains(@class,"rating-display")]', doc.document);
    var vod_remarks = ratingNode ? text(ratingNode).trim() : "";

    // 导演 / 主演
    var directorNodes = $('//div[contains(@class,"max-w-6xl")]//div[contains(@class,"font-light") and contains(@class,"mb-2")]', doc.document);
    var vod_director = "";
    var vod_actor = "";
    for (var d = 0; d < directorNodes.length; d++) {
      var dText = text(directorNodes[d]).trim();
      if (dText.indexOf("导演：") > -1) {
        vod_director = dText.replace("导演：", "").trim();
      } else if (dText.indexOf("主演：") > -1) {
        vod_actor = dText.replace("主演：", "").trim().split(" / ").join(",");
      }
    }

    // 剧情简介
    var proseNode = $1('//div[contains(@class,"prose")]', doc.document);
    var vod_content = proseNode ? text(proseNode).trim() : "";
    if (vod_content.length > 500) vod_content = vod_content.substring(0, 500) + "...";

    // 播放列表：从 switchSource(id, 'url', 'type') 按钮中提取
    var episodes = [];
    var sourceButtons = $('//button[contains(@onclick,"switchSource")]', doc.document);
    for (var s = 0; s < sourceButtons.length; s++) {
      var onclick = attr(sourceButtons[s], "onclick") || "";
      var btnText = text(sourceButtons[s]).trim();
      var srcMatch = onclick.match(/switchSource\s*\(\s*\d+\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/);
      if (srcMatch) {
        episodes.push({
          name: btnText || ("播放源 " + (s + 1)),
          nid: srcMatch[1],
          url: srcMatch[1]
        });
      }
    }

    // 剧集列表（如果有多集）
    var episodeButtons = $('//button[contains(@onclick,"switchEpisode") or contains(@onclick,"playEpisode")]', doc.document);
    if (episodeButtons.length > 0 && episodes.length === 0) {
      for (var e = 0; e < episodeButtons.length; e++) {
        var eOnclick = attr(episodeButtons[e], "onclick") || "";
        var eText = text(episodeButtons[e]).trim();
        var eMatch = eOnclick.match(/'([^']+\.m3u8[^']*)'/);
        if (eMatch) {
          episodes.push({
            name: eText || ("第" + (e + 1) + "集"),
            nid: eMatch[1],
            url: eMatch[1]
          });
        }
      }
    }

    var result = {
      vod_actor: vod_actor,
      vod_area: vod_area,
      vod_class: vod_class,
      vod_content: vod_content,
      vod_director: vod_director,
      vod_id: vod_id,
      vod_lang: "",
      vod_name: vod_name,
      vod_pic: vod_pic,
      vod_time: "",
      vod_year: vod_year,
      vod_remarks: vod_remarks,
      episodes: episodes,
      similar: []
    };

    return success(result);
  } catch (e) {
    console.error("[detail]", e.message || e);
    return err("[detail] " + (e.message || e));
  }
}

function play(params) {
  var url = params.url || params.nid || "";
  if (!url) return err("缺少播放地址");
  return Promise.resolve(success(url));
}

async function search(keyword, page) {
  try {
    if (!page) page = 1;

    // 搜索需要 POST 并带 CSRF token
    var homeHtml = await client.get("/");
    var csrfMatch = homeHtml.match(/csrf-token['"]\s+content=['"](.*?)['"]/);
    var csrfToken = csrfMatch ? csrfMatch[1] : "";

    var searchUrl = "/search";
    if (page > 1) searchUrl += "?page=" + page;

    var body = "q=" + encodeURIComponent(keyword);
    var extraHeaders = {
      "Content-Type": "application/x-www-form-urlencoded"
    };
    if (csrfToken) {
      extraHeaders["X-CSRF-TOKEN"] = csrfToken;
    }

    var htmlStr = await client.post(searchUrl, body, extraHeaders);
    var data = parseMovieCards(htmlStr);

    return pageResult(page, data.pages, data.list, data.pages * data.list.length);
  } catch (e) {
    console.error("[search]", e.message || e);
    return err("[search] " + (e.message || e));
  }
}

// ========== 导出 ==========

module.exports = {
  home: home,
  list: list,
  detail: detail,
  search: search,
  play: play
};
