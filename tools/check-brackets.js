const fs = require('fs');

// 读取index.html文件
const htmlContent = fs.readFileSync('index.html', 'utf8');

// 提取<script>标签之间的内容
const startMarker = '<script>';
const endMarker = '</script>';

let startIndex = htmlContent.indexOf(startMarker);
if (startIndex !== -1) {
    startIndex += startMarker.length;
    const endIndex = htmlContent.indexOf(endMarker, startIndex);
    if (endIndex !== -1) {
        const jsCode = htmlContent.substring(startIndex, endIndex);

        // 保存到临时文件进行逐行检查
        fs.writeFileSync('temp_js_check.js', jsCode);
        console.log('已将JavaScript代码保存到 temp_js_check.js 进行检查');

        // 检查括号匹配
        let braceCount = 0;
        let parenCount = 0;
        let bracketCount = 0;
        let lineNum = 1;
        let charPos = 0;

        for (let i = 0; i < jsCode.length; i++) {
            const ch = jsCode[i];
            if (ch === '\n') {
                lineNum++;
                charPos = 0;
            } else {
                charPos++;
            }

            if (ch === '{') braceCount++;
            else if (ch === '}') braceCount--;
            else if (ch === '(') parenCount++;
            else if (ch === ')') parenCount--;
            else if (ch === '[') bracketCount++;
            else if (ch === ']') bracketCount--;

            if (braceCount < 0) {
                console.log(`⚠️  括号错误：在第 ${lineNum} 行，第 ${charPos} 列多了一个 }`);
                braceCount = 0;
            }
            if (parenCount < 0) {
                console.log(`⚠️  括号错误：在第 ${lineNum} 行，第 ${charPos} 列多了一个 )`);
                parenCount = 0;
            }
            if (bracketCount < 0) {
                console.log(`⚠️  括号错误：在第 ${lineNum} 行，第 ${charPos} 列多了一个 ]`);
                bracketCount = 0;
            }
        }

        console.log(`总计: ${braceCount} 个未匹配的花括号 {, ${parenCount} 个未匹配的圆括号 (, ${bracketCount} 个未匹配的方括号 [`);
    }
}