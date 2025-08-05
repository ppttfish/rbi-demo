const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const puppeteer = require('puppeteer');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());

let browser = null;
let page = null;
let currentUrl = '';

// DOM节点提取脚本
const DOM_EXTRACTOR_SCRIPT = `
window._RBINodes = {
  getData: function(opts = {}) {
    const { userInfo = {}, resourceServe = '', resourceServeOpen = false } = opts;
    
    // 序列化DOM节点
    function serializeNode(node, depth = 0) {
      if (depth > 50) return null; // 防止过深递归
      
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent.trim();
        return text ? { type: 'text', content: text } : null;
      }
      
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      
      const result = {
        type: 'element',
        nodeName: node.nodeName.toLowerCase(),
        attributes: {},
        children: [],
        styles: {},
        boundingRect: null
      };
      
      // 提取属性
      for (let attr of node.attributes) {
        let value = attr.value;
        
        // 处理资源URL
        if (['src', 'href', 'action'].includes(attr.name) && value) {
          if (resourceServeOpen && resourceServe) {
            if (value.startsWith('http') || value.startsWith('//')) {
              value = resourceServe + '/proxy?url=' + encodeURIComponent(value);
            } else if (value.startsWith('/')) {
              value = resourceServe + value;
            }
          }
        }
        
        result.attributes[attr.name] = value;
      }
      
      // 提取计算样式
      if (node.nodeType === Node.ELEMENT_NODE) {
        const computedStyle = window.getComputedStyle(node);
        const importantStyles = [
          'display', 'position', 'top', 'left', 'right', 'bottom',
          'width', 'height', 'margin', 'padding', 'border',
          'background', 'color', 'font-family', 'font-size', 'font-weight',
          'text-align', 'line-height', 'z-index', 'opacity', 'visibility',
          'overflow', 'transform', 'transition'
        ];
        
        importantStyles.forEach(prop => {
          const value = computedStyle.getPropertyValue(prop);
          if (value && value !== 'initial' && value !== 'normal') {
            result.styles[prop] = value;
          }
        });
        
        // 获取元素位置信息
        try {
          const rect = node.getBoundingClientRect();
          result.boundingRect = {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            top: rect.top,
            left: rect.left,
            right: rect.right,
            bottom: rect.bottom
          };
        } catch (e) {
          // 忽略获取位置失败的情况
        }
      }
      
      // 递归处理子节点
      for (let child of node.childNodes) {
        const serializedChild = serializeNode(child, depth + 1);
        if (serializedChild) {
          result.children.push(serializedChild);
        }
      }
      
      return result;
    }
    
    // 提取页面信息
    const pageInfo = {
      url: window.location.href,
      title: document.title,
      timestamp: Date.now(),
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY
      }
    };
    
    // 序列化整个文档
    const domTree = serializeNode(document.documentElement);
    
    return {
      pageInfo,
      domTree,
      userInfo
    };
  },
  
  // 监听DOM变化
  startMutationObserver: function(callback) {
    if (window._RBIMutationObserver) {
      window._RBIMutationObserver.disconnect();
    }
    
    window._RBIMutationObserver = new MutationObserver((mutations) => {
      const changes = [];
      
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              changes.push({
                type: 'added',
                target: this.getNodePath(mutation.target),
                node: this.serializeNode(node)
              });
            }
          });
          
          mutation.removedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              changes.push({
                type: 'removed',
                target: this.getNodePath(mutation.target),
                node: this.getNodePath(node)
              });
            }
          });
        } else if (mutation.type === 'attributes') {
          changes.push({
            type: 'attribute',
            target: this.getNodePath(mutation.target),
            attributeName: mutation.attributeName,
            newValue: mutation.target.getAttribute(mutation.attributeName)
          });
        }
      });
      
      if (changes.length > 0) {
        callback(changes);
      }
    });
    
    window._RBIMutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true
    });
  },
  
  // 获取节点路径
  getNodePath: function(node) {
    const path = [];
    while (node && node !== document.documentElement) {
      let index = 0;
      let sibling = node.previousSibling;
      while (sibling) {
        if (sibling.nodeType === Node.ELEMENT_NODE && sibling.nodeName === node.nodeName) {
          index++;
        }
        sibling = sibling.previousSibling;
      }
      path.unshift({
        nodeName: node.nodeName.toLowerCase(),
        index: index
      });
      node = node.parentNode;
    }
    return path;
  }
};
`;

// 初始化浏览器
async function initBrowser() {
  try {
    browser = await puppeteer.launch({
      headless: false,
      defaultViewport: { width: 1920, height: 1080 },
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    page = await browser.newPage();
    
    // 注入DOM提取脚本
    await page.evaluateOnNewDocument(DOM_EXTRACTOR_SCRIPT);
    
    // 监听页面加载完成
    page.on('domcontentloaded', async () => {
      await setupDOMMonitoring();
      await captureDOMState();
    });
    
    page.on('load', async () => {
      await setupDOMMonitoring();
      await captureDOMState();
    });
    
    console.log('浏览器初始化成功');
  } catch (error) {
    console.error('浏览器初始化失败:', error);
  }
}

// 设置DOM监控
async function setupDOMMonitoring() {
  if (!page) return;
  
  try {
    // 启动DOM变化监听
    await page.evaluate(() => {
      if (window._RBINodes) {
        window._RBINodes.startMutationObserver((changes) => {
          // 通过自定义事件发送变化
          window.dispatchEvent(new CustomEvent('domChanges', { detail: changes }));
        });
      }
    });
    
    // 监听DOM变化事件
    await page.evaluateOnNewDocument(() => {
      window.addEventListener('domChanges', (event) => {
        window._pendingDOMChanges = event.detail;
      });
    });
    
    console.log('DOM监控设置完成');
  } catch (error) {
    console.error('设置DOM监控失败:', error);
  }
}

// 捕获DOM状态
async function captureDOMState() {
  if (!page) return;
  
  try {
    const data = await page.evaluate(async (opts) => {
      if (window._RBINodes) {
        return window._RBINodes.getData({
          userInfo: opts.userInfo || {},
          resourceServe: opts.resourceServe || '',
          resourceServeOpen: opts.resourceServeOpen || false
        });
      }
      return null;
    }, {
      userInfo: {},
      resourceServe: 'http://localhost:3001',
      resourceServeOpen: true
    });
    
    if (data) {
      // 广播DOM数据给所有客户端
      io.emit('domUpdate', {
        type: 'full',
        data: data,
        timestamp: Date.now()
      });
      
      currentUrl = data.pageInfo.url;
      console.log('DOM状态已捕获:', data.pageInfo.url);
    }
  } catch (error) {
    console.error('捕获DOM状态失败:', error);
  }
}

// 检查并发送DOM变化
async function checkDOMChanges() {
  if (!page) return;
  
  try {
    const changes = await page.evaluate(() => {
      const pending = window._pendingDOMChanges;
      window._pendingDOMChanges = null;
      return pending;
    });
    
    if (changes && changes.length > 0) {
      io.emit('domUpdate', {
        type: 'incremental',
        changes: changes,
        timestamp: Date.now()
      });
      console.log('发送DOM增量更新:', changes.length, '个变化');
    }
  } catch (error) {
    console.error('检查DOM变化失败:', error);
  }
}

// 定期检查DOM变化
setInterval(checkDOMChanges, 100);

// Socket连接处理
io.on('connection', (socket) => {
  console.log('客户端连接:', socket.id);
  
  // 发送当前DOM状态给新连接的客户端
  if (page && currentUrl) {
    captureDOMState();
  }
  
  // 处理导航请求
  socket.on('navigate', async (data) => {
    try {
      const { url } = data;
      console.log('导航到:', url);
      
      if (page) {
        await page.goto(url, { waitUntil: 'networkidle0' });
        // 页面加载完成后会自动触发DOM捕获
      }
    } catch (error) {
      console.error('导航失败:', error);
      socket.emit('error', { message: '导航失败', error: error.message });
    }
  });
  
  // 处理鼠标点击
  socket.on('mouseClick', async (data) => {
    try {
      const { x, y, button = 'left' } = data;
      console.log('鼠标点击:', x, y, button);
      
      if (page) {
        await page.mouse.click(x, y, { button });
        // DOM变化会通过MutationObserver自动检测
      }
    } catch (error) {
      console.error('鼠标点击失败:', error);
    }
  });
  
  // 处理鼠标移动
  socket.on('mouseMove', async (data) => {
    try {
      const { x, y } = data;
      
      if (page) {
        await page.mouse.move(x, y);
      }
    } catch (error) {
      console.error('鼠标移动失败:', error);
    }
  });
  
  // 处理键盘输入
  socket.on('keyPress', async (data) => {
    try {
      const { key, text } = data;
      console.log('键盘输入:', key, text);
      
      if (page) {
        if (text) {
          await page.keyboard.type(text);
        } else if (key) {
          await page.keyboard.press(key);
        }
      }
    } catch (error) {
      console.error('键盘输入失败:', error);
    }
  });
  
  // 处理表单输入
  socket.on('inputChange', async (data) => {
    try {
      const { selector, value } = data;
      console.log('表单输入:', selector, value);
      
      if (page) {
        await page.focus(selector);
        await page.evaluate((sel) => {
          const element = document.querySelector(sel);
          if (element) element.value = '';
        }, selector);
        await page.type(selector, value);
      }
    } catch (error) {
      console.error('表单输入失败:', error);
    }
  });
  
  // 处理滚动
  socket.on('scroll', async (data) => {
    try {
      const { deltaX, deltaY } = data;
      
      if (page) {
        await page.mouse.wheel({ deltaX, deltaY });
      }
    } catch (error) {
      console.error('滚动失败:', error);
    }
  });
  
  // 处理页面刷新
  socket.on('refresh', async () => {
    try {
      if (page) {
        await page.reload({ waitUntil: 'networkidle0' });
      }
    } catch (error) {
      console.error('页面刷新失败:', error);
    }
  });
  
  // 处理后退
  socket.on('goBack', async () => {
    try {
      if (page) {
        await page.goBack({ waitUntil: 'networkidle0' });
      }
    } catch (error) {
      console.error('后退失败:', error);
    }
  });
  
  // 处理前进
  socket.on('goForward', async () => {
    try {
      if (page) {
        await page.goForward({ waitUntil: 'networkidle0' });
      }
    } catch (error) {
      console.error('前进失败:', error);
    }
  });
  
  socket.on('disconnect', () => {
    console.log('客户端断开连接:', socket.id);
  });
});

// 查找可用端口
async function findAvailablePort(startPort = 3001) {
  const net = require('net');
  
  return new Promise((resolve) => {
    const server = net.createServer();
    
    server.listen(startPort, () => {
      const port = server.address().port;
      server.close(() => {
        resolve(port);
      });
    });
    
    server.on('error', () => {
      resolve(findAvailablePort(startPort + 1));
    });
  });
}

// 优雅关闭函数
async function gracefulShutdown() {
  console.log('\n正在关闭服务器...');
  
  try {
    if (browser) {
      console.log('关闭浏览器...');
      await browser.close();
    }
    
    if (server) {
      console.log('关闭HTTP服务器...');
      server.close(() => {
        console.log('服务器已关闭');
        process.exit(0);
      });
    }
  } catch (error) {
    console.error('关闭过程中出错:', error);
    process.exit(1);
  }
}

// 启动服务器
async function startServer() {
  try {
    const PORT = await findAvailablePort(3001);
    
    server.listen(PORT, async () => {
      console.log(`服务器运行在端口 ${PORT}`);
      console.log(`请确保前端连接到 http://localhost:${PORT}`);
      await initBrowser();
    });
    
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`端口 ${PORT} 已被占用，正在尝试其他端口...`);
        startServer();
      } else {
        console.error('服务器错误:', error);
      }
    });
    
  } catch (error) {
    console.error('启动服务器失败:', error);
    process.exit(1);
  }
}

// 监听进程信号
process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
process.on('SIGQUIT', gracefulShutdown);

process.on('uncaughtException', (error) => {
  console.error('未捕获的异常:', error);
  gracefulShutdown();
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('未处理的Promise拒绝:', reason);
  gracefulShutdown();
});

// 启动服务器
startServer();