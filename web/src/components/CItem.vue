<script setup lang="ts">
import { h, VNode, computed } from 'vue'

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

interface Props {
  node: DOMNode
  onElementClick?: (event: MouseEvent, node: DOMNode) => void
  onElementMouseMove?: (event: MouseEvent, node: DOMNode) => void
}

const props = defineProps<Props>()

// 渲染DOM节点
function renderNode(node: DOMNode): VNode | string {
  if (!node) return ''
  
  if (node.type === 'text') {
    return node.content || ''
  }
  
  if (node.type === 'element' && node.nodeName) {
    // 处理属性
    const attrs: Record<string, any> = {}
    
    if (node.attributes) {
      Object.entries(node.attributes).forEach(([key, value]) => {
        // 转换HTML属性到Vue属性
        if (key === 'class') {
          attrs.class = value
        } else if (key === 'style') {
          attrs.style = value
        } else if (key.startsWith('data-')) {
          attrs[key] = value
        } else if (['id', 'src', 'href', 'alt', 'title', 'type', 'value', 'placeholder'].includes(key)) {
          attrs[key] = value
        }
      })
    }
    
    // 合并计算样式
    if (node.styles) {
      const styleStr = Object.entries(node.styles)
        .map(([prop, value]) => `${prop}: ${value}`)
        .join('; ')
      
      if (attrs.style) {
        attrs.style += '; ' + styleStr
      } else {
        attrs.style = styleStr
      }
    }
    
    // 添加事件监听
    attrs.onClick = (event: MouseEvent) => {
      event.preventDefault()
      props.onElementClick?.(event, node)
    }
    
    attrs.onMousemove = (event: MouseEvent) => {
      props.onElementMouseMove?.(event, node)
    }
    
    // 递归渲染子节点
    const children: (VNode | string)[] = []
    if (node.children) {
      node.children.forEach(child => {
        const rendered = renderNode(child)
        if (rendered) {
          children.push(rendered)
        }
      })
    }
    
    // 处理特殊标签
    if (['script', 'style', 'meta', 'link', 'title'].includes(node.nodeName)) {
      return ''
    }
    
    // 创建虚拟DOM节点
    return h(node.nodeName, attrs, children.length > 0 ? children : undefined)
  }
  
  return ''
}

// 计算渲染结果
const renderedNode = computed(() => {
  return renderNode(props.node)
})
</script>

<template>
  <component :is="renderedNode" />
</template>