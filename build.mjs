/**
 * 零后端构建。公开目录 docs 仅包含自托管的静态资源，适用于 GitHub Pages 的子目录部署。
 * 同时在仓库外生成一个单文件版本。两个版本共用应用代码，不会复制本机记录或运行环境。
 */
import {build} from 'esbuild'
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const write=(path,content)=>writeFile(path,content,'utf8')
const load=path=>readFile(path,'utf8')
await mkdir('docs',{recursive:true})
await mkdir('standalone',{recursive:true})
const generated=await build({
  entryPoints:['src/app.jsx'],bundle:true,write:false,format:'iife',platform:'browser',
  target:['es2022'],minify:true,legalComments:'inline',charset:'utf8',
  define:{'process.env.NODE_ENV':'"production"'},
  banner:{js:'/*! 知微健康 · 浏览器发布包。由 build.mjs 自动打包，含 React、React DOM 与 Lucide。详注源码在 src 目录。入口负责读取本地日记、渲染表单和图表，记录不会通过网络传输。第三方许可见 THIRD-PARTY.txt。 */'}
})
const js=generated.outputFiles[0].text
const css=await load('src/style.css')
const files=['mark.svg','desk.svg','valley.webp']
const urls={}
for(const name of files){
  await copyFile('public/'+name,'docs/'+name)
  const mime=name.endsWith('svg')?'svg+xml':'webp'
  urls[name]='data:image/'+mime+';base64,'+(await readFile('public/'+name)).toString('base64')
}
// 保存依赖版权信息。离线版也将该许可作为不可执行的文本文档嵌入。
let licenses=''
for(const pkg of ['react','react-dom','scheduler','lucide-react']){
  licenses+=pkg+'\n'+await load('node_modules/'+pkg+'/LICENSE')+'\n'
}
await write('docs/THIRD-PARTY.txt',licenses.trimEnd()+'\n')
await write('docs/.nojekyll','')
await write('docs/app.js',js)
await write('docs/style.css',css)

/** 内联版本只允许运行哈希匹配的脚本。两个版本都禁止联网接口、外部字体、表单提交和插件。 */
const digest=s=>createHash('sha256').update(s).digest('base64')
function html(inline){
  const embed=s=>files.reduce((text,name)=>text.replaceAll('./'+name,urls[name]),s)
  const executable=inline?embed(js).replace(/<\/script/gi,'<\\/script'):js
  const scriptSource=inline?"'sha256-"+digest(executable)+"'":"'self'"
  const code=inline?'<script>'+executable+'</script>':'<script src="./app.js"></script>'
  const styles=inline?'<style>'+embed(css)+'</style>':'<link rel="stylesheet" href="./style.css">'
  return [
    '<!doctype html>','<!-- 知微健康。此页面由 build.mjs 生成。所有记录只保存在浏览器，正文与插图随站点提供。 -->',
    '<html lang="zh-CN"><head>','<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    '<meta name="referrer" content="no-referrer">',
    '<meta name="theme-color" content="#119477">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src '+scriptSource+'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">',
    '<title>知微健康 · 我的健康日记</title>',
    '<link rel="icon" href="'+(inline?urls['mark.svg']:'./mark.svg')+'">',styles,'</head>',
    '<body><div id="root"></div><noscript>请启用 JavaScript 以使用本机健康日记。</noscript>',
    code,inline?'<template>'+licenses.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template>':'','</body></html>'
  ].join('\n')
}
await write('docs/index.html',html(false))
await write('standalone/zhiwei.html',html(true))
