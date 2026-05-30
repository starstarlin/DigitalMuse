const fs = require('fs');
const vm = require('vm');

// 读取index.html文件
const htmlContent = fs.readFileSync('index.html', 'utf8');

// 提取JavaScript代码部分
const scriptRegex = /<script>([\s\S]*?)<\/script>/gi;
let match;
let allJSCode = '';

while ((match = scriptRegex.exec(htmlContent)) !== null) {
    allJSCode += '\n' + match[1] + '\n';
}

// 尝试编译JavaScript代码
try {
    new vm.Script(allJSCode);
    console.log('✅ JavaScript 语法检查通过！');

    // 额外检查特定问题
    console.log('🔍 正在检查特定语法问题...');

    // 检查是否存在语法错误
    const suspiciousPatterns = [
        /config\.params && \w+\s+\|\|/,  // 检查类似 "config.params && model ||" 的模式
        /config\.params && \w+,\s+/      // 检查类似 "config.params && max_duration," 的模式
    ];

    let hasIssues = false;
    suspiciousPatterns.forEach((pattern, index) => {
        const found = allJSCode.match(pattern);
        if (found) {
            console.log(`❌ 发现潜在语法错误模式 ${index + 1}:`, found[0]);
            hasIssues = true;
        }
    });

    if (!hasIssues) {
        console.log('✅ 未发现明显的语法错误模式');
    }

} catch (error) {
    console.log('❌ JavaScript 语法错误:', error.message);
}