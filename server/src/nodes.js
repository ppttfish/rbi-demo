/** 获取页面节点信息
 * 
 * @author ywchen
 */

/**
 * Generates 32 bit FNV-1a hash from the given string.
 * As explained here: http://isthe.com/chongo/tech/comp/fnv/
 *
 * @param s {string} String to generate hash from.
 * @param [h] {number} FNV-1a hash generation init value.
 * @returns {number} The result integer hash.
 */
getUniqueHash.BASE = 0x811c9dc5;
function getUniqueHash(s, h = getUniqueHash.BASE) {
    const l = s.length;
    for (let i = 0; i < l; i++) {
        h ^= s.charCodeAt(i);
        h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
    }
    return h >>> 0;
}

const Nodes = {
    hasPassword:false,
    winVar:"RBI_DOMS",                  // 挂载在window上的对象的属性名称
    filterAttributeReg:/[<>&#()"]/,      // 过滤的HTML标签属性正则
    // filterAttributes:FAConfig.attrs,
    filterAttributes:[

    ],
    excludeTags:[                       // 排除的HTML标签名列表；和includeTags参数有互斥，includeTags优先级大于excludeTags；对象是空为无过滤；该数据取body内容
        "SCRIPT", "#comment"
        // , "IFRAME"
    ], 
    includeTags:[                       // 包含的HTML标签名列表；和excludeTags参数有互斥，includeTags优先级大于excludeTags；对象是空为无过滤；该数据取head内容
        // "STYLE",                     // 单个标签过滤[STYLE]
        // "STYLE>#text",               // XPath过滤[STYLE>#text],匹配尾
        // ":HEAD>STYLE"                // 只过滤根[:HEAD>STYLE],根有[BODY、HEAD]，匹配头
        ":HEAD>META",
        ":HEAD>STYLE",
        ":HEAD>LINK"
    ],
    filterNodeTypes:[                   // 过滤的HTML标签类型
        3, 8
    ],
    isFilterAttribute(attr){            // 过滤的HTML标签属性
       return  Nodes.filterAttributeReg.test(attr);
    },
    getPath(path){
        let origin = location.origin;
        let pathname = location.pathname;
        if(/^\/\//.test(path)){
            return path;
        } else if(/^\.\//.test(path)){ // 以【./】当前目录开头
            return origin + (pathname.endsWith('/') ? pathname.substring(0, pathname.length - 1) : pathname) + path.replace(/^\.\//, "/");
        }else if(/^\//.test(path)){     // 以【/】根开头
            return origin + path;
        }else if(/^\.\.\//.test(path)){
            pathname = pathname.endsWith('/') ? pathname.substring(0, pathname.length - 1) : pathname;
            let test = "";
            let cpath = path.replace(/^(..\/)+/g, (numPath) => {test = numPath; return "/"});
            let num = test.split("../").length - 1;
            let arrPathname = pathname.split("/");
            let carrPath = arrPathname.slice(0, arrPathname.length - num);
            return origin + carrPath.join("/") + cpath;
        }
        return path;
    },
    isIncludesXPath(includeTags, XPath){
        includeTags = includeTags || [];
        XPath = XPath || "";
        let result = false;
        includeTags.some((xtag) => {
            let reg1 = new RegExp("^" + xtag);     // 匹配头
            let reg2 = new RegExp(xtag + "$");      // 匹配尾
            // console.log(`isIncludesXPath:`,XPath,(/^:/.test(XPath) && reg1.test(XPath)) , !/^:/.test(XPath) && reg2.test(XPath),reg1)
            if((/^:/.test(XPath) && reg1.test(XPath)) || (!/^:/.test(XPath) && reg2.test(XPath))){
                result = true;
                return true; //  退出循环
            }
        })
        return result;
    },
    isFilter(ele, XPath, opts){         // 过滤的HTML标签
        ele = ele || {}
        XPath = XPath || "";
        opts = opts || {};
        let includeTags = opts.includeTags || [];
        let excludeTags = opts.excludeTags || [];
        let nodeName = ele.nodeName;
        // let pNodeName = ele.parentNode?.nodeName;
        // console.log(`DDDDDD:`,`${pNodeName}>${nodeName}`, nodeName,ele.parentNode)


        // 强行过滤逻辑 --- debug ---
        if(nodeName == "LINK" && ele.attributes?.as?.nodeValue == "script"){
            return true
        }

        // console.log("isFilter:", !includeTags.includes(nodeName) , !includeTags.includes(XPath)  , !includeTags.includes(rootXPath),rootXPath,opts)
        if(includeTags.length > 0 && (!includeTags.includes(nodeName) && !this.isIncludesXPath(includeTags, XPath))){
        // if(includeTags.length > 0 && (!includeTags.includes(nodeName) && !includeTags.includes(XPath)  && !includeTags.includes(rootXPath))){
            return true;
        }

        if(excludeTags.length > 0 && (excludeTags.includes(nodeName) || this.isIncludesXPath(includeTags, XPath))){
            return true;
        }

        return false;
    },
    isEmpty(value){                     // 值是否为空
        if(value === null || value === undefined || value === ""){
            return true;
        }
        let val = value.replace(/^\s+|\s+$/g, "");
        if(val === ""){
            return true;
        }
        return false;
    },
    getKey: () => {                     // 生动随机Key
        let key = `M_${(Math.ceil(Math.random() * 999999999999999)).toString().padStart(15, "0")}`;
        return key;
    },
    parseStyle(style){                  // 行内样式转成对象列表
        style = style || "";
        let styles = style.split(";");
        let result = {};
        styles.forEach((styl) => {
            styl = styl || "";
            let styls = styl.split(":");
            if(Nodes.isEmpty(styls[0]) || Nodes.isEmpty(styls[1])){
                return 
            }
            result[styls[0]] = styls[1];
        });
        return result;
    },
    getStyles(ele){                     // 获取dom节点的所有样式，*必需window和document参数
        let win = window;
        let doc = document;
        if (ele.currentStyle) {
            return ele.currentStyle;
        }
        return win.getComputedStyle(ele, null) || doc.defaultView.getComputedStyle(ele, null);
    },
    getComputedStyles(ele){       // 获取dom节点的所有样式，*必需window和document参数
        // ele = ele || {};
        // console.log(`nodeType:`,ele)
        if(!ele){
            return {};
        }
        if(Nodes.filterNodeTypes.includes(ele.nodeType)){
            return;
        }
        return Nodes.getStyles(ele);
    },
    getAttributes(ele){                 // 获取dom节点的所有属性
        ele = ele || {};
        let attributes = {}
        let attrs = ele.attributes || {}
        let type = ele.type || "";
        let keys = Object.keys(attrs);
        
        // 新增处理分支：针对 BR/P 标签的特殊处理
        if (ele.nodeName === "BR") {
            // 保留 BR 标签的 HTML 结构标识
            attributes._isLineBreak = true;
            // 捕获可能存在的 textContent（某些模板引擎会在 BR 中写文本）
            if (ele.textContent.trim() !== "") {
                attributes.textContent = ele.textContent;
            }
        }

        if (ele.nodeName === "P") {
            // 保留 P 标签的完整文本内容（包含子节点的文本聚合）
            const textContent = Array.from(ele.childNodes)
                .filter(node => node.nodeType === Node.TEXT_NODE)
                .map(node => node.textContent)
                .join("");
            if (textContent) {
                attributes.textContent = textContent;
            }
        }

        if(ele.nodeName == "#text"){
            attributes["textContent"] = ele.nodeValue;
        }
        if(ele.nodeName == "INPUT" && (type == "checkbox" || type == "radio" )){
            attributes["checked"] = ele.checked;
        }
        if (ele.nodeName === "IMG") {
            attributes.currentSrc = ele.currentSrc;
        }

        keys.map((key) => {
            let item = attrs[key];
            let name = item.name;
            let value = item.value;
            if(["src", "href"].includes(name)){
                value = this.getPath(value)
            }
            !Nodes.isFilterAttribute(name) && (attributes[name] = value);
        });
        if ((ele.nodeName === "INPUT" && (type == "text" || type == "password" || type == ""|| type == null)) || ele.nodeName === "TEXTAREA") {
            // if (ele.nodeName === "INPUT" && Nodes.hasPassword) {
            // console.log(`Input:`,`${ele.name}=${ele.value}  `,`${ele.attributes}`);
            attributes.value = ele.value;
            attributes.nodeValue = ele.value;
        }
        // ele.className == "UITest-scroll-content-child" && console.log(`attributes:`, attributes,"=",attrs)
        return attributes;
    },
    getHeadStyle(){

    },
    getNodeSrc(url, userInfo, win = window) {


        if (!url || typeof url !== 'string' || url.startsWith('data:image') || !Nodes.resourceServeOpen) return url;
        let uri;
        try {
            uri = new URL(url, win.location.href)
        } catch (e) {
            console.log('catch error ===>', e);
        }
        if (!uri) {
            try {
                uri = new URL(decodeURIComponent(url), win.location.href)
            } catch (e) {
                console.log('catch decodeURIComponent error ===>')
            }
        }
        if (!uri) return url;
        // 文件path
        const path = uri.pathname
        const extensionIndex = path ? path.lastIndexOf('.') : -1;
        // 文件后缀，如果判断不了后缀，由后端来判断
        let suffix = '';
        if (extensionIndex > -1) {
            let s = path.substring(extensionIndex + 1)
            const reg = /^[A-Za-z0-9]+$/
            if (reg.test(s)) {
                suffix = '.' + s;
            }
        }
        let urlStr = uri.href
        // console.log(`urlStr:`,`${urlStr}`,url)
        const hashIndex = urlStr.indexOf('#');
        if (hashIndex > -1) {
            urlStr = urlStr.substring(0, hashIndex)
        }
        const urlKey = encodeURIComponent(urlStr);
        const fileName = getUniqueHash(urlKey).toString().replace('-', '_');
        const userId = (Nodes.IS_RBI_RESOURCE_USER && userInfo.userId) ? userInfo.userId : "default";
        // const userId = userInfo.userId || 'default';
        // console.log("LogInfo-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=", userId, userInfo)
        // console.log(`fileName-abc:`,`${url}=>${fileName}`,window.location.href)
        return `${Nodes.resourceServe}/${userId}/${fileName}${suffix}`
    },
    getXPathTo(element) {
        if (element.id) // 如果有 id 属性，则使用 id 定位
            return 'id("' + element.id + '")';
    
        if (element === document.body) // 如果是 body 元素，则返回 body 节点
            return element.tagName.toLowerCase();
    
        var ix = 0;
        var siblings = element.parentNode.childNodes; // 获取父节点的所有子节点
    
        for (var i = 0; i < siblings.length; i++) {
            var sibling = siblings[i];
            
            if (sibling === element) // 找到目标节点，构建 XPath
                return Nodes.getXPathTo(element.parentNode) + '/' + element.tagName.toLowerCase() + '[' + (ix + 1) + ']';
            
            if (sibling.nodeType === 1 && sibling.tagName === element.tagName) // 统计同级同名节点个数
                ix++;
        }
    },
   	extractfileUrl(href, baseUrl) {
        let url;
        try {
            url = new URL(href, baseUrl);
        } catch (e) {
            console.error('Invalid URL:', href);
            return null;
        }
        // 移除哈希和查询参数部分
        let cleanHref = url.href.split('#')[0].split('?')[0];
        let pathname = url.pathname.toLowerCase();
        // 定义一个包含所有目标文件扩展名的数组
        const fileExtensions = [
            '.apk',
            '.img|',
            '.pdf',
            '.doc',
            '.docx',
            '.xls',
            '.xlsx',
            '.ppt',
            '.pptx',
            '.txt',
            '.jpg',
            '.jpeg',
            '.png',
            '.log',
            '.gif',
            '.zip',
            '.rar',
            '.7z',
            '.tar.gz'
        ];

        // 检查路径名是否以任何一个文件扩展名结尾
        const hasFileExtension = fileExtensions.some(ext => pathname.endsWith(ext));

        if (hasFileExtension) {
            // console.log('pathname:', pathname)
            return cleanHref;
        }
        return null;
    }, 
    loop(childEles, parentEle, opts, XPath = "", XPath2 = ""){
        XPath = XPath || "";
        XPath2 = XPath2 || XPath.replace(/^:/, "/HTML/");
        childEles = childEles || [];    
        parentEle = parentEle || {};
		let fileLinks = [];
        let test = opts.test || (() => {});
        const userInfo = opts.userInfo || {}
        let nodes = [];
        // console.log(`loop:`,`${XPath2}`);
        let tagNameCounts = {}; // 当前标签索引
        childEles.forEach((ele) => {
            let nodeName = ele.nodeName;
            let curXpath = `${XPath}${XPath ? `>${nodeName}` : nodeName}`;

            // 添加JS真正的Xpath
            let curXpath2 = "";
            let index = tagNameCounts[nodeName] || 0;
            index++;
            tagNameCounts[nodeName] = index;
            if(":BODY" == XPath2){          // 顶部是Body时转换为HTML/BODY
                curXpath2 = `/HTML/BODY`;
            }else if(":HEAD" == XPath2){    // 顶部是Head时转换为HTML/HEAD
                curXpath2 = `/HTML/HEAD`;
            }
            // nodeName值为#text时，其Xpath值为父节点的Xpath值;因#text不能在Xpath中无法使用
            if(nodeName == "#text"){
                curXpath2 = XPath2;
            }else{  
                curXpath2 = `${XPath2}/${nodeName}[${index}]`;
            }
            // 过滤节点
            if(!ele || Nodes.isFilter(ele, curXpath, opts)){
                return ;
            }


            let attributes = Nodes.getAttributes(ele, parentEle);
            // delete attributes.style;
            let styleString = attributes.style || "";
            const attrStyles = {};
            // 去掉问号部分并按 & 拆分
            const paramsArray = styleString.replace(/\s+/, '').split(';');
            // 遍历每个参数，拆分成 key 和 value
            paramsArray.forEach(param => {
                const [key, value] = param.split(':');
                if (!key) { return }
                attrStyles[key] = value || "";
            });
            if(attrStyles.display == "none"){
                return ;
            }
            let sunNodesBody = Nodes.loop(ele.childNodes, ele, opts, curXpath, curXpath2);
			sunNodes = sunNodesBody.nodes;
	        fileLinks = fileLinks.concat(sunNodesBody.fileLinks); // 合并子节点的 fileLinks

            let styles = {}//Nodes.getComputedStyles(ele);
            let key = Nodes.getKey();

            let attrs = {};
            if (Nodes.resourceServeOpen) {
                if(nodeName === 'INPUT' && attributes.src) {
                    attrs.src = this.getNodeSrc(attributes.src, userInfo, opts.win);
                }
				// 提取 file 文件名（如果是 <a> 标签且 href 指向 file）
                if ((nodeName === 'A' || nodeName === 'a') && attributes.href) {
                    const fileUrl = this.extractfileUrl(attributes.href, opts.baseUrl || window.location.href);
                    if (fileUrl) {
                        attrs.href = this.getNodeSrc(fileUrl, userInfo, opts.win);
                        fileLinks.push({originUrl: fileUrl, serverUrl: attrs.href, userId: userInfo.userId});             
                        // 发现 file 链接: nodeName: A, fileUrl: https://www.bcia.com.cn/files/upload/dowmload/qitagonggao/qitagonggao_20240828_01.file, attrs.href: http://192.168.13.28:9082/dbd49418d9506a2ec1aa0382ee4a5406/1971338992.file， userinfo: dbd49418d9506a2ec1aa0382ee4a5406
                        //console.log(`发现 file 链接: nodeName: ${nodeName}, fileUrl: ${fileUrl}, attrs.href: ${attrs.href}， userinfo: ${userInfo.userId}`);
                    }
                }
                if (nodeName === "IMG") {
                    attrs.src = this.getNodeSrc(attributes.currentSrc, userInfo, opts.win);
                }
                if (nodeName === 'LINK' && attributes.href && ['preload', 'stylesheet', "shortcut icon", "icon"].includes(attributes.rel)) {
                    /* 解决【https://www.bcia.com.cn/wza/main/index2.html】地址，在样式是<link rel="stylesheet" href="../css/reset.css" id="test">时的解析
                       此时attributes.href的值是【https://www.bcia.com.cn/wza/main/css/reset.css】，而ele.getAttribute("href")的值是【https://www.bcia.com.cn/wza/css/reset.css】，后者是对的
                    */
                    // attrs.href = this.getNodeSrc(attributes.href, userInfo);
                    attrs.href = this.getNodeSrc(ele.getAttribute("href"), userInfo, opts.win);
                }
                // 替换style属性中的background img
                const reg = /url\(['"]?([^'"\)]+)['"]?\)/g
                if (attributes.style && attributes.style.includes('background') && attributes.style.includes('url')) {
                    attributes.style = attributes.style.replace(reg, (match, url) => {
                        if (url.includes('data:')) {
                            return match
                        }
                        return `url('${this.getNodeSrc(url, userInfo, opts.win)}')`
                    })
                }
                if (attributes.background) {
                    attributes.background = this.getNodeSrc(attributes.background, userInfo, opts.win)
                }
                if (nodeName === 'STYLE') {
                    try {
                        sunNodes[0].attrs.textContent = sunNodes[0].attrs.textContent.replace(reg, (match, url) => {
                            if (url.includes('data:')) {
                                return match
                            }
                            return `url('${this.getNodeSrc(url, userInfo, opts.win)}')`
                        })
                    } catch (e) {
                        attrs.styleReplaceError = e.message
                    }
                }
            }
            if(nodeName == "CANVAS"){
                nodeName = "IMG";
                styles.height = attributes.height;
                styles.width = attributes.width;
                attrs.src = ele.toDataURL('image/png');
            }
            if (nodeName === "IFRAME") {
                attrs['rbi-iframe-id'] = encodeURIComponent(attributes.src)
            }
            if (nodeName === "AUDIO") {
                attrs['data-paused'] = ele.paused
            }
            let node = {
                // key,
                XPath:curXpath,
                XPath2:curXpath2,
                // XPath3:Nodes.getXPathTo(ele),
                nodeName:nodeName,
                attrs:{
                    ...attributes, // 可以只留必须的属性
                    ...attrs,
                },
                // styles:{...styles},
                children:[...sunNodes]
            };
            test && test(node, ele);
            // ele.attributes[ID_NAME] = key;
            opts.win[Nodes.winVar] = opts.win[Nodes.winVar] || {};
            opts.win[Nodes.winVar][key] = ele;
            nodes.push(node);
        })
        return {nodes, fileLinks};
    },
    /** 获取dom列表
     * 
     * @returns elements
     */
    getNodes(userInfo, doc = document, win = window){
        win[Nodes.winVar] = win[Nodes.winVar] || {};
        let nodes = Nodes.loop(doc.body?.childNodes, doc.body, {
            excludeTags:Nodes.excludeTags,
            userInfo,
            win
        }, ":BODY"); // 加冒号代表是根，根有【BODY、HEAD】
        return nodes
    },
    getStyle(styles){
        styles = styles || {};
        let keys = Object.keys(styles);
        let result = {};
        keys.forEach((key) => {
            if(/\d+/.test(key)){
                return;
            }
            result[key] = styles[key];
        });
        return result;
    },
    getDataInner({userInfo, resourceServe, resourceServeOpen, IS_RBI_RESOURCE_USER, doc = document, win = window}){
        let hasPassword = false; //document.querySelectorAll("input[type='password']").length > 0;
        Nodes.hasPassword = hasPassword;
        Nodes.resourceServe = resourceServe;
        Nodes.resourceServeOpen = resourceServeOpen;
        Nodes.IS_RBI_RESOURCE_USER = IS_RBI_RESOURCE_USER;
        let startTime = new Date();
        let bodyResult= Nodes.getNodes(userInfo, doc, win);
		let nodes = bodyResult.nodes;
     	let fileLinksBody = bodyResult.fileLinks;
        let endTime = new Date();


        let styleResult = Nodes.loop(doc.head?.childNodes, doc.head, {
            includeTags:Nodes.includeTags,
            userInfo,
            win
        }, ":HEAD"); // 加冒号代表是根，根有【BODY、HEAD】

		let styleNodes = styleResult.nodes;
        let fileLinksHead = styleResult.fileLinks;
        // 合并所有的 fileLinks
        let allfileLinks = [...fileLinksBody, ...fileLinksHead];

        // DocType信息
        let doctype = document.doctype;
        let doctypeName = doctype?.name || "";
        let publicId = doctype?.publicId || "";
        let systemId = doctype?.systemId || "";

        return {
            browser:{
                userAgent:window.navigator.userAgent,
                appName:window.navigator.appName,
                platform:window.navigator.platform,
                url:window.location.href,
            },
            doctype:{
                hasDoctype:!!doctype,
                name:doctypeName,
                publicId,
                systemId
            },
            type:"load",
            title:doc.title,
            canDownload:'http://localhost/download.html' != window.location.href,
            hasPassword:hasPassword,
            // bodyStyle:this.getStyle(Nodes.getComputedStyles(document.body)),
            bodyClass:doc.body?.className,
            bodyAttrs:Nodes.getAttributes(doc.querySelector("body")),
            htmlAttrs:Nodes.getAttributes(doc.querySelector("html")),
            scrollTop:doc?.body?.scrollTop + doc.querySelector("html")?.scrollTop,
            nodes:[...styleNodes, ...nodes],
            // nodes,
            styleNodes,
			fileLinks: allfileLinks, // 添加 fileLinks 到返回数据
            // styleNodes,
            time:endTime - startTime,
            startTime,
            // TODO: 每次发送信息带上当前的url
            // href: location.href,
            // instructData:argsData // 不容易把数据传输进来，所以放在response.js中添加
        }
    },
    getData(params) {
        const iframeEleList = document.querySelectorAll('iframe')
        const result = Nodes.getDataInner(params)
        let iframeResult = [];
        try {
            if (iframeEleList && iframeEleList.length) {
                Array.from(iframeEleList).forEach(iframeEle => {
                    const doc = iframeEle.contentDocument
                    const win = iframeEle.contentWindow;
                    if (doc && win) {
                        const iframeData = Nodes.getDataInner({...params, doc, win});
                        const iframeUrl = encodeURIComponent(iframeEle.src)
                        iframeResult.push({...iframeData, iframeUrl})
                    }
                })
            }
        } catch (e) {
            console.log('get iframe data error', e);
        }
        return {...result, iframeResult}
    }
}

window.RBINodes = Nodes;
// export default Nodes;
// module.exports = Nodes;
