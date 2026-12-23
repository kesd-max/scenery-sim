/**
 * GLSL 模板字符串预检。
 *
 * ## 为什么需要这个脚本
 *
 * 本项目在 GLSL 模板字符串里写注释时，反复误用反引号包住标识符：
 *
 *   const VERT = ` ... * 「vCorner.y」 是 0 到 1 ... `;
 *   //                ^ 若这里写成反引号，模板就提前闭合了
 *
 * JS 的模板字符串在遇到第一个反引号时就闭合，于是后半段变成普通代码，
 * esbuild 报的是
 *
 *   ERROR: Expected ";" but found "vCorner"
 *
 * —— 错误信息指向注释里的**英文单词**，而不是真正的反引号位置，
 * 极难一眼定位。这个错误在本项目已重复出现 6 次。
 *
 * ## 检查两件事
 *
 * 1. **模板字符串内是否有裸反引号**
 * 2. **GLSL 变量名是否撞上保留字**（`patch` 曾让整段片元着色器
 *    静默失效，Three.js 只打一条 console error 就回退默认着色）
 *
 * ## 检查 1 为什么必须交给 esbuild，而不是自己扫字符（踩过）
 *
 * 第一版是手写扫描器：从 `/* glsl *\/ \`` 标记后逐字符走，
 * 遇到未转义反引号就当闭合。它在语义上没错 —— 那个反引号**确实**闭合了模板 ——
 * 但后果是：块被截断在那里，**后面所有的裸反引号再也扫不到**。
 * 而裸反引号通常成对出现（包 `a` 和包 `b`），源文件反引号总数是偶数，
 * 连奇偶校验都放过去了。脚本报 PASS，`npm run build` 报错，排查重来一遍。
 *
 * 改用 `esbuild.transformSync`：裸反引号必然让后续代码变成非法语法，
 * 解析器直接定位到出错行列。**能过解析 == 模板内没有裸反引号**，
 * 判定是完备的，且不需要我维护半个 JS 词法分析器。
 *
 * 用法：`node tools/check-glsl.mjs`
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * GLSL ES 3.0 保留字。
 *
 * 撞上就不是"编译告警"，而是**整段着色器编译失败**，
 * 而 Three 只打一条 console error 就回退到默认材质 ——
 * 表现是「改了 shader 参数但像素一位不变」，极易误诊为 HMR 缓存。
 * `patch` 就是这么踩的（曲面细分关键字）。
 */
const RESERVED = [
  // 存储 / 参数限定符
  'const', 'in', 'out', 'inout', 'uniform', 'attribute', 'varying',
  'buffer', 'shared', 'coherent', 'volatile', 'restrict', 'readonly', 'writeonly',
  // 类型
  'void', 'bool', 'int', 'uint', 'float', 'double',
  'vec2', 'vec3', 'vec4', 'bvec2', 'bvec3', 'bvec4',
  'ivec2', 'ivec3', 'ivec4', 'uvec2', 'uvec3', 'uvec4',
  'mat2', 'mat3', 'mat4', 'mat2x2', 'mat2x3', 'mat2x4',
  'mat3x2', 'mat3x3', 'mat3x4', 'mat4x2', 'mat4x3', 'mat4x4',
  'sampler2D', 'sampler3D', 'samplerCube', 'sampler2DShadow',
  'sampler2DArray', 'sampler2DArrayShadow', 'isampler2D', 'usampler2D',
  // 控制流
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default',
  'break', 'continue', 'return', 'discard',
  // 保留关键字（这一批最容易误用为变量名）
  'patch', 'sample', 'subroutine', 'input', 'output', 'common', 'partition',
  'active', 'filter', 'resource', 'superp', 'asm', 'class', 'union', 'enum',
  'typedef', 'template', 'this', 'packed', 'goto', 'inline', 'noinline',
  'public', 'static', 'extern', 'external', 'interface', 'long', 'short',
  'half', 'fixed', 'unsigned', 'sizeof', 'cast', 'namespace', 'using',
  'row_major', 'precise',
];

function collect(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|mjs)$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

/**
 * 从源码里提取所有 `/* glsl *\/ \`...\`` 形式的模板块。
 *
 * 注意：这里**只用于查保留字**，不用于查裸反引号。
 * 它按 JS 语义在第一个未转义反引号处截断 —— 若模板里真有裸反引号，
 * 截出来的块会偏短，但那正是"真实的块"，保留字检查依然有效。
 * 裸反引号本身交给 esbuild 判（见文件头说明）。
 */
function extractGlslBlocks(src) {
  const blocks = [];
  const marker = /\/\*\s*glsl\s*\*\/\s*`/g;
  let m;
  while ((m = marker.exec(src)) !== null) {
    const start = m.index + m[0].length;
    let i = start;
    let depth = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === '\\') { i += 2; continue; }
      if (ch === '$' && src[i + 1] === '{') { depth++; i += 2; continue; }
      if (ch === '}' && depth > 0) { depth--; i++; continue; }
      if (ch === '`' && depth === 0) break;
      i++;
    }
    blocks.push({
      start,
      end: i,
      text: src.slice(start, i),
      line: src.slice(0, start).split('\n').length,
    });
    marker.lastIndex = i + 1;
  }
  return blocks;
}

let errors = 0;
const files = collect(path.join(ROOT, 'src'));
let checkedBlocks = 0;

for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');

  // ---- 检查 1：裸反引号 / 模板未闭合（交给 esbuild 解析）----
  try {
    /**
     * loader 必须按扩展名选。
     *
     * 曾一律用 'ts'，结果 6 个 `.tsx` 文件全部误报「模板未闭合」——
     * 因为 ts loader 不认识 JSX，把 `<div className="pause">` 里的
     * 引号当成了字符串起止。误报比漏报更糟：会让人开始怀疑工具而不是代码。
     */
    transformSync(src, {
      loader: file.endsWith('.tsx') ? 'tsx' : 'ts',
      format: 'esm',
    });
  } catch (e) {
    const first = e.errors?.[0];
    if (first) {
      const loc = first.location;
      const lineText = loc ? src.split('\n')[loc.line - 1]?.trim() : '';
      console.log(`  FAIL  ${rel}:${loc?.line ?? '?'}:${loc?.column ?? '?'}：模板字符串未闭合`);
      console.log(`         解析器报：${first.text}`);
      if (lineText) console.log(`         该行内容：${lineText}`);
      console.log('         → 最常见原因：GLSL 注释里用反引号包了标识符');
    } else {
      console.log(`  FAIL  ${rel}：${e.message}`);
    }
    errors++;
    continue; // 语法都不成立，后续检查没意义
  }

  // ---- 检查 2：模板块内的保留字 ----
  const blocks = extractGlslBlocks(src);
  checkedBlocks += blocks.length;

  for (const b of blocks) {
    // 去掉块内注释后再查保留字（注释里提到保留字是合法的）
    const noComments = b.text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');

    for (const r of RESERVED) {
      // 声明形式：类型 + 名称
      const decl = new RegExp(
        `\\b(?:float|int|bool|uint|vec[234]|ivec[234]|uvec[234]|mat[234]|sampler2D)\\s+${r}\\b`,
      );
      // 形参 / 函数名形式
      const fn = new RegExp(`\\b(?:float|void|int|vec[234])\\s+${r}\\s*\\(`);
      if (decl.test(noComments) || fn.test(noComments)) {
        console.log(`  FAIL  ${rel}:${b.line}：GLSL 保留字被用作变量名「${r}」`);
        console.log('         → 会导致片元着色器编译失败，Three 静默回退默认着色');
        errors++;
      }
    }
  }
}

console.log(`\n检查 ${files.length} 个文件 / ${checkedBlocks} 个 GLSL 模板块`);
if (errors === 0) {
  console.log('RESULT: PASS');
  process.exit(0);
} else {
  console.log(`RESULT: FAIL (${errors} 项)`);
  process.exit(1);
}