// video-kpkuang Widget - 看片狂人
// ========== 依赖 ==========

var _r = require('../lib/response');
var success = _r.success;
var err = _r.err;
var pageResult = _r.pageResult;

var _http = require('../lib/http');
var CryptoJS = require('../lib/crypto-js');

// ========== 配置 ==========

var BASE_URL = "https://kuang3.cfd";

var client = _http.createClient(BASE_URL, {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Referer": BASE_URL + "/"
});

var CATEGORIES = [
  { id: "1", desc: "电影" },
  { id: "2", desc: "连续剧" },
  { id: "4", desc: "动漫" },
  { id: "3", desc: "综艺" },
  { id: "37", desc: "短剧" }
];

// 直连切片线路优先级 ID
var DIRECT_SLICE_LINES = [11, 20, 18, 5, 10, 14, 13, 15, 17, 9, 6, 7, 8, 12, 16, 21, 22, 23, 24, 25, 26, 27];

// ========== 辅助函数 ==========

function decodePlayUrl(rawUrl) {
  if (!rawUrl) return "";
  if (rawUrl.indexOf("http://") === 0 || rawUrl.indexOf("https://") === 0) {
    return rawUrl;
  }
  try {
    // 切掉前3个混淆字符后做 Base64 解码
    return CryptoJS.enc.Utf8.stringify(CryptoJS.enc.Base64.parse(rawUrl.slice(3)));
  } catch (e) {
    return rawUrl;
  }
}

function parseCardsFromHtml(htmlStr) {
  var vodList = [];
  var cardRegex = /<li[^>]*class="[^"]*fed-list-item[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
  var m;

  while ((m = cardRegex.exec(htmlStr)) !== null) {
    var block = m[1];

    var hrefM = block.match(/href="(\/voddetail\/\d+\/?)"/);
    if (!hrefM) continue;
    var vod_id = hrefM[1];

    var picM = block.match(/data-original="([^"]+)"/);
    if (!picM) picM = block.match(/src="([^"]+)"/);
    var vod_pic = picM ? picM[1] : "";

    var titleM = block.match(/class="[^"]*title[^"]*">([^<]+)<\/span>/);
    if (!titleM) titleM = block.match(/<a[^>]*title="([^"]+)"/);
    if (!titleM) titleM = block.match(/<h2[^>]*>([^<]+)<\/h2>/);
    if (!titleM) titleM = block.match(/class="cinema_title">([^<]+)<\/span>/);
    var vod_name = titleM ? titleM[1].trim() : "";

    var remarksM = block.match(/class="[^"]*fed-list-remarks[^"]*"[^>]*>([^<]*)<\/span>/);
    if (!remarksM) remarksM = block.match(/class="[^"]*fed-list-name[^"]*"[^>]*>([^<]*)<\/span>/);
    var vod_remarks = remarksM ? remarksM[1].replace(/&nbsp;/g, " ").trim() : "";

    if (vod_id && vod_name) {
      vodList.push({
        vod_id: vod_id,
        vod_name: vod_name,
        vod_pic: vod_pic,
        vod_remarks: vod_remarks
      });
    }
  }

  return vodList;
}

// ========== API 实现 ==========

/**
 * 首页货架推荐
 */
async function home() {
  try {
    var homeCats = [
      { id: "1", desc: "热门电影" },
      { id: "2", desc: "热播剧集" },
      { id: "37", desc: "精选短剧" }
    ];

    var promises = [];
    for (var i = 0; i < homeCats.length; i++) {
      (function (cat) {
        promises.push(
          list(cat.id, 1).then(function (res) {
            var items = (res && res.data && res.data.list) ? res.data.list.slice(0, 18) : [];
            return {
              type_id: String(cat.id),
              type_name: cat.desc,
              vod_list: items
            };
          }).catch(function (e) {
            console.error("[home] " + cat.desc + " error:", e.message || e);
            return { type_id: String(cat.id), type_name: cat.desc, vod_list: [] };
          })
        );
      })(homeCats[i]);
    }

    var result = await Promise.all(promises);
    return success(result);
  } catch (e) {
    console.error("[home]", e.message || e);
    return err("[home] " + (e.message || e));
  }
}

/**
 * 分类列表
 */
async function list(typeId, page) {
  try {
    if (!typeId) typeId = "1";
    if (!page) page = 1;

    var url = "/vodtype/" + typeId + "/";
    var htmlStr = await client.get(url);
    var vodList = parseCardsFromHtml(htmlStr);

    return pageResult(page, 20, vodList, vodList.length * 20);
  } catch (e) {
    console.error("[list]", e.message || e);
    return err("[list] " + (e.message || e));
  }
}

/**
 * 影视搜索
 */
async function search(keyword, page) {
  try {
    if (!keyword) return err("缺少搜索关键词");
    if (!page) page = 1;

    var url = "/index.php?m=vod-search&wd=" + encodeURIComponent(keyword);
    var htmlStr = await client.get(url);
    var vodList = parseCardsFromHtml(htmlStr);

    return pageResult(page, 1, vodList, vodList.length);
  } catch (e) {
    console.error("[search]", e.message || e);
    return err("[search] " + (e.message || e));
  }
}

/**
 * 影视详情
 */
async function detail(params) {
  try {
    var rawId = params.vod_id || params.url || "";
    if (!rawId) return err("缺少影片标识");

    var detailUrl = rawId;
    if (detailUrl.indexOf("http") !== 0 && detailUrl.indexOf("/voddetail/") !== 0) {
      detailUrl = "/voddetail/" + rawId.replace(/\D/g, "") + "/";
    }

    var htmlStr = await client.get(detailUrl);

    // 标题
    var titleM = htmlStr.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    var vod_name = titleM ? titleM[1].replace(/<[^>]+>/g, "").trim() : "";

    // 封面
    var picM = htmlStr.match(/class="[^"]*fed-list-pics[^"]*"[^>]*data-original="([^"]+)"/);
    if (!picM) picM = htmlStr.match(/class="[^"]*fed-lazy[^"]*"[^>]*data-original="([^"]+)"/);
    var vod_pic = picM ? picM[1] : "";

    // 年份与演职员
    var yearM = vod_name.match(/\((\d{4})\)/);
    var vod_year = yearM ? yearM[1] : "";
    if (yearM) {
      vod_name = vod_name.replace(/\(\d{4}\)/, "").trim();
    }

    var directorM = htmlStr.match(/导演[：:]([\s\S]*?)<\/li>/);
    var vod_director = directorM ? directorM[1].replace(/<[^>]+>/g, "").trim() : "";

    var actorM = htmlStr.match(/主演[：:]([\s\S]*?)<\/li>/);
    var vod_actor = actorM ? actorM[1].replace(/<[^>]+>/g, "").trim() : "";

    var descM = htmlStr.match(/class="[^"]*fed-part-content[^"]*"[^>]*>([\s\S]*?)<\/p>/);
    var vod_content = descM ? descM[1].replace(/<[^>]+>/g, "").trim() : "";

    // 选集列表：按线路面板提取直连切片源，过滤掉不可播的第三方网页解析外链
    var episodes = [];
    var parts = htmlStr.split("<li class=\"fed-play-item fed-drop-item\">");
    var invalidKeywords = ["VIP解析", "VIP", "AB线", "BY线", "DR线", "MD线", "解析"];

    for (var idx = 1; idx < parts.length; idx++) {
      var p = parts[idx];
      var labelM = p.match(/来自\s*<span[^>]*>([^<]+)<\/span>\s*的播放列表/);
      var label = labelM ? labelM[1].trim() : ("线路 " + idx);

      var isInvalid = false;
      for (var k = 0; k < invalidKeywords.length; k++) {
        if (label.indexOf(invalidKeywords[k]) > -1) {
          isInvalid = true;
          break;
        }
      }
      if (isInvalid) continue;

      var linkRegex = /href="(\/vodplay\/\d+-\d+-\d+\.html)"[^>]*>([\s\S]*?)<\/a>/g;
      var lm;
      while ((lm = linkRegex.exec(p)) !== null) {
        var epUrl = lm[1];
        var epName = lm[2].replace(/<[^>]+>/g, "").trim();
        if (epName === "立即播放" || epName === "开始播放") {
          epName = "正片";
        }

        episodes.push({
          name: label + " - " + epName,
          nid: epUrl,
          url: epUrl
        });
      }
    }

    // 兜底：如果过滤后为空，回退所有播放链接
    if (episodes.length === 0) {
      var anyRegex = /href="(\/vodplay\/\d+-\d+-\d+\.html)"[^>]*>([\s\S]*?)<\/a>/g;
      var am;
      while ((am = anyRegex.exec(htmlStr)) !== null) {
        var aUrl = am[1];
        var aName = am[2].replace(/<[^>]+>/g, "").trim();
        if (aName === "立即播放" || aName === "开始播放") aName = "正片";
        episodes.push({
          name: aName || ("第" + (episodes.length + 1) + "集"),
          nid: aUrl,
          url: aUrl
        });
      }
    }

    var isShort = (htmlStr.indexOf("短剧") !== -1 || (params && params.type_id === "37"));

    var result = {
      vod_actor: vod_actor,
      vod_area: "",
      vod_class: "",
      vod_content: vod_content,
      vod_director: vod_director,
      vod_id: rawId,
      vod_lang: "",
      vod_name: vod_name,
      vod_pic: vod_pic,
      vod_time: "",
      vod_year: vod_year,
      vod_remarks: "",
      orientation: isShort ? "portrait" : undefined,
      is_portrait: isShort ? true : undefined,
      episodes: episodes,
      similar: []
    };

    return success(result);
  } catch (e) {
    console.error("[detail]", e.message || e);
    return err("[detail] " + (e.message || e));
  }
}

/**
 * 播放取链
 */
async function play(params) {
  try {
    var playUrl = params.nid || params.url || "";
    if (!playUrl) return err("缺少播放地址");

    if (playUrl.indexOf("http://") === 0 || playUrl.indexOf("https://") === 0) {
      return success(playUrl);
    }

    // 1. 请求当前播放页面
    var htmlStr = await client.get(playUrl);
    var dataPlayM = htmlStr.match(/id="fed-play-iframe"[^>]*data-play="([^"]+)"/);
    if (!dataPlayM) dataPlayM = htmlStr.match(/data-play="([^"]+)"/);

    if (dataPlayM) {
      var decoded = decodePlayUrl(dataPlayM[1]);
      if (decoded && (decoded.indexOf(".m3u8") > -1 || decoded.indexOf(".mp4") > -1)) {
        return success(decoded);
      }
    }

    // 2. 若当前页解码出的不是 m3u8（如遇到 VIP 网页外链），自动在其切片线路中寻找真实 m3u8
    var pm = playUrl.match(/\/vodplay\/(\d+)-(\d+)-(\d+)\.html/);
    if (pm) {
      var vodId = pm[1];
      var epId = pm[3];

      for (var i = 0; i < DIRECT_SLICE_LINES.length; i++) {
        var lineId = DIRECT_SLICE_LINES[i];
        var candPath = "/vodplay/" + vodId + "-" + lineId + "-" + epId + ".html";
        try {
          var candHtml = await client.get(candPath);
          var cdm = candHtml.match(/id="fed-play-iframe"[^>]*data-play="([^"]+)"/);
          if (!cdm) cdm = candHtml.match(/data-play="([^"]+)"/);
          if (cdm) {
            var cDecoded = decodePlayUrl(cdm[1]);
            if (cDecoded && (cDecoded.indexOf(".m3u8") > -1 || cDecoded.indexOf(".mp4") > -1)) {
              return success(cDecoded);
            }
          }
        } catch (eCand) {}
      }
    }

    return err("未找到可用切片播放地址");
  } catch (e) {
    console.error("[play]", e.message || e);
    return err("[play] " + (e.message || e));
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
