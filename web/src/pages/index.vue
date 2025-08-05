<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { io, Socket } from 'socket.io-client'
import CItem from '../components/CItem.vue'

defineOptions({
  name: 'BrowserMirror',
})

interface DOMNode {
  type: 'element' | 'text'
  nodeName?: string
  content?: string
  attributes?: Record<string, string>
  styles?: Record<string, string>
  children?: DOMNode[]
  boundingRect?: {
    x: number
    y: number
    width: number
    height: number
    top: number
    left: number
    right: number
    bottom: number
  }
}

interface PageInfo {
  url: string
  title: string
  timestamp: number
  viewport: {
    width: number
    height: number
    scrollX: number
    scrollY: number
  }
}

interface DOMData {
  pageInfo: PageInfo
  domTree: DOMNode
  userInfo: any
}

// 状态管理
const socket = ref<Socket | null>(null)
const isConnected = ref(false)
const currentUrl = ref('')
const pageTitle = ref('')
const domTree = ref<DOMNode | null>(null)
const pageInfo = ref<PageInfo | null>(null)
const inputUrl = ref('http://10.200.188.10:5173/#/')
const isLoading = ref(false)
const serverPort = ref(3001)
const connectionError = ref('')

// 尝试连接到服务器
async function connectToServer(port = 3001) {
  try {
    if (socket.value) {
      socket.value.disconnect()
    }
    
    console.log(`尝试连接到端口 ${port}...`)
    socket.value = io(`http://localhost:${port}`, {
      timeout: 5000,
      forceNew: true
    })
    
    socket.value.on('connect', () => {
      isConnected.value = true
      connectionError.value = ''
      serverPort.value = port
      console.log(`已连接到服务器端口 ${port}`)
    })
    
    socket.value.on('disconnect', () => {
      isConnected.value = false
      console.log('与服务器断开连接')
    })
    
    socket.value.on('connect_error', (error) => {
      console.log(`端口 ${port} 连接失败:`, error.message)
      connectionError.value = `连接端口 ${port} 失败`
      
      if (port === 3001) {
        setTimeout(() => tryOtherPorts(), 1000)
      }
    })
    
    // 监听DOM更新
    socket.value.on('domUpdate', (data) => {
      console.log('收到DOM更新:', data.type)
      
      if (data.type === 'full') {
        // 完整DOM更新
        const domData: DOMData = data.data
        pageInfo.value = domData.pageInfo
        currentUrl.value = domData.pageInfo.url
        pageTitle.value = domData.pageInfo.title
        domTree.value = domData.domTree
        isLoading.value = false
        console.log('完整DOM已更新:', domData.pageInfo.url)
      } else if (data.type === 'incremental') {
        // 增量DOM更新
        console.log('增量DOM更新:', data.changes.length, '个变化')
        // 这里可以实现更精细的增量更新逻辑
        // 为了简化，暂时忽略增量更新
      }
    })
    
    socket.value.on('error', (error) => {
      console.error('服务器错误:', error)
      isLoading.value = false
    })
    
  } catch (error) {
    console.error('连接失败:', error)
    connectionError.value = '连接失败'
  }
}

// 尝试其他端口
async function tryOtherPorts() {
  const ports = [3002, 3003, 3004, 3005]
  
  for (const port of ports) {
    if (!isConnected.value) {
      await new Promise(resolve => setTimeout(resolve, 1000))
      await connectToServer(port)
      if (isConnected.value) break
    }
  }
  
  if (!isConnected.value) {
    connectionError.value = '无法连接到服务器，请确保服务器已启动'
  }
}

// 手动重连
function reconnect() {
  connectionError.value = ''
  connectToServer(serverPort.value)
}

// 导航到指定URL
function navigate() {
  if (!socket.value || !inputUrl.value) return
  
  isLoading.value = true
  socket.value.emit('navigate', { url: inputUrl.value })
}

// 处理元素点击
function handleElementClick(event: MouseEvent, node: DOMNode) {
  if (!socket.value || !node.boundingRect) return
  
  console.log('点击元素:', node.nodeName, node.boundingRect)
  
  // 发送点击事件到服务器
  socket.value.emit('mouseClick', {
    x: node.boundingRect.x + (node.boundingRect.width / 2),
    y: node.boundingRect.y + (node.boundingRect.height / 2),
    button: 'left'
  })
}

// 处理鼠标移动
function handleElementMouseMove(event: MouseEvent, node: DOMNode) {
  if (!socket.value || !node.boundingRect) return
  
  // 计算相对于元素的鼠标位置
  const rect = (event.target as HTMLElement).getBoundingClientRect()
  const relativeX = event.clientX - rect.left
  const relativeY = event.clientY - rect.top
  
  socket.value.emit('mouseMove', {
    x: node.boundingRect.x + relativeX,
    y: node.boundingRect.y + relativeY
  })
}

// 处理键盘输入
function handleKeyPress(event: KeyboardEvent) {
  if (!socket.value) return
  
  socket.value.emit('keyPress', {
    key: event.key,
    text: event.key.length === 1 ? event.key : null
  })
}

// 处理滚动
function handleScroll(event: WheelEvent) {
  if (!socket.value) return
  
  socket.value.emit('scroll', {
    deltaX: event.deltaX,
    deltaY: event.deltaY
  })
}

// 刷新页面
function refresh() {
  if (!socket.value) return
  socket.value.emit('refresh')
}

// 后退
function goBack() {
  if (!socket.value) return
  socket.value.emit('goBack')
}

// 前进
function goForward() {
  if (!socket.value) return
  socket.value.emit('goForward')
}

onMounted(() => {
  connectToServer()
  document.addEventListener('keydown', handleKeyPress)
})

onUnmounted(() => {
  if (socket.value) {
    socket.value.disconnect()
  }
  document.removeEventListener('keydown', handleKeyPress)
})
</script>

<template>
  <div class="browser-mirror">
    <!-- 控制面板 -->
    <div class="control-panel">
      <div class="connection-status">
        <span :class="{ connected: isConnected, disconnected: !isConnected }">
          {{ isConnected ? `已连接 (端口: ${serverPort}) - DOM镜像模式` : '未连接' }}
        </span>
        <span v-if="connectionError" class="error-message">{{ connectionError }}</span>
        <button v-if="!isConnected" @click="reconnect" class="reconnect-btn">重新连接</button>
      </div>
      
      <div class="navigation">
        <button @click="goBack" :disabled="!isConnected">←</button>
        <button @click="goForward" :disabled="!isConnected">→</button>
        <button @click="refresh" :disabled="!isConnected">⟳</button>
        
        <input 
          v-model="inputUrl" 
          @keydown.enter="navigate"
          placeholder="输入网址..."
          class="url-input"
          :disabled="!isConnected"
        />
        
        <button @click="navigate" :disabled="!isConnected || isLoading">
          {{ isLoading ? '加载中...' : '访问' }}
        </button>
      </div>
      
      <div class="page-info" v-if="pageInfo">
        <span class="current-url">当前页面: {{ pageInfo.url }}</span>
        <span class="page-title" v-if="pageInfo.title">标题: {{ pageInfo.title }}</span>
        <span class="viewport-info">
          视口: {{ pageInfo.viewport.width }}x{{ pageInfo.viewport.height }}
          滚动: ({{ pageInfo.viewport.scrollX }}, {{ pageInfo.viewport.scrollY }})
        </span>
      </div>
    </div>
    
    <!-- DOM镜像显示区域 -->
    <div class="mirror-container" @wheel="handleScroll">
      <div v-if="isLoading" class="loading">
        <div class="loading-spinner"></div>
        <p>页面加载中...</p>
      </div>
      
      <div v-else-if="domTree" class="dom-view">
        <CItem 
          :node="domTree" 
          :onElementClick="handleElementClick"
          :onElementMouseMove="handleElementMouseMove"
        />
      </div>
      
      <div v-else-if="!isConnected" class="no-connection">
        <p>{{ connectionError || '请等待连接到服务器...' }}</p>
        <button @click="reconnect" class="retry-btn">重试连接</button>
      </div>
      
      <div v-else class="no-page">
        <p>请输入网址开始浏览</p>
      </div>
    </div>
    
    <!-- 操作说明 -->
    <div class="instructions">
      <h3>DOM镜像技术说明:</h3>
      <ul>
        <li><strong>实时DOM同步</strong>：服务端提取完整DOM结构并实时传输</li>
        <li><strong>真实交互</strong>：所有HTML元素都是真实可交互的</li>
        <li><strong>高性能</strong>：只传输DOM数据，无图片/视频流</li>
        <li><strong>增量更新</strong>：使用MutationObserver监听变化，只传输差异</li>
        <li><strong>资源代理</strong>：图片、CSS等资源通过服务器代理</li>
      </ul>
      
      <h4>操作方式:</h4>
      <ul>
        <li>点击任何元素都会同步到远程浏览器</li>
        <li>键盘输入实时传输</li>
        <li>鼠标移动和滚动同步</li>
        <li>支持所有标准浏览器操作</li>
      </ul>
      
      <div class="troubleshooting">
        <h4>故障排除:</h4>
        <p>如果连接失败，请确保:</p>
        <ul>
          <li>服务器已启动 (运行 <code>cd server && npm start</code>)</li>
          <li>端口3001-3005没有被其他程序占用</li>
          <li>防火墙允许本地连接</li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.browser-mirror {
  max-width: 1400px;
  margin: 0 auto;
  padding: 20px;
  font-family: Arial, sans-serif;
}

.control-panel {
  background: #f5f5f5;
  padding: 15px;
  border-radius: 8px;
  margin-bottom: 20px;
  border: 1px solid #ddd;
}

.connection-status {
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.connected {
  color: #4CAF50;
  font-weight: bold;
}

.disconnected {
  color: #f44336;
  font-weight: bold;
}

.error-message {
  color: #ff6b6b;
  font-size: 12px;
}

.reconnect-btn, .retry-btn {
  padding: 4px 8px;
  background: #007bff;
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
}

.reconnect-btn:hover, .retry-btn:hover {
  background: #0056b3;
}

.navigation {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.navigation button {
  padding: 8px 12px;
  border: 1px solid #ccc;
  background: white;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
}

.navigation button:hover:not(:disabled) {
  background: #f0f0f0;
}

.navigation button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.url-input {
  flex: 1;
  padding: 8px 12px;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 14px;
}

.page-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: #666;
}

.mirror-container {
  border: 2px solid #ddd;
  border-radius: 8px;
  min-height: 600px;
  background: white;
  position: relative;
  overflow: auto;
}

.loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 600px;
}

.loading-spinner {
  width: 40px;
  height: 40px;
  border: 4px solid #f3f3f3;
  border-top: 4px solid #3498db;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 10px;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.dom-view {
  width: 100%;
  min-height: 100%;
}

.no-connection, .no-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 600px;
  text-align: center;
  color: #666;
  font-size: 16px;
  gap: 10px;
}

.instructions {
  margin-top: 20px;
  padding: 15px;
  background: #f9f9f9;
  border-radius: 8px;
  border: 1px solid #e0e0e0;
}

.instructions h3, .instructions h4 {
  margin-top: 0;
  color: #333;
}

.instructions ul {
  margin: 10px 0;
  padding-left: 20px;
}

.instructions li {
  margin-bottom: 5px;
  color: #555;
}

.troubleshooting {
  margin-top: 15px;
  padding-top: 15px;
  border-top: 1px solid #ddd;
}

.troubleshooting code {
  background: #f0f0f0;
  padding: 2px 4px;
  border-radius: 3px;
  font-family: monospace;
}
</style>
