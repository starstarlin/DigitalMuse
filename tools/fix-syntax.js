#!/usr/bin/env node

// 修复index.html中的语法错误
const fs = require('fs');
const path = require('path');

// 读取原文件
const filePath = '/Users/linxinyu/林星星/claude code/DigitalMuse/index.html';
let content = fs.readFileSync(filePath, 'utf8');

// 找到重复的函数定义并删除它
// 重复定义位于约第427行开始，正确的定义位于约第526行
const lines = content.split('\n');

// 找到两个函数定义的起始位置
let firstFuncStart = -1;
let secondFuncStart = -1;

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('async function loadAPIConfigs() {') && firstFuncStart === -1) {
    firstFuncStart = i;
  } else if (lines[i].includes('async function loadAPIConfigs() {') && firstFuncStart !== -1) {
    secondFuncStart = i;
    break;
  }
}

console.log(`找到第一个函数定义在行: ${firstFuncStart + 1}, 第二个在行: ${secondFuncStart + 1}`);

// 删除第一个（错误的）函数定义直到下一个函数或显著标记
let endOfFirstFunc = firstFuncStart;
for (let i = firstFuncStart + 1; i < lines.length && i < secondFuncStart; i++) {
  if (lines[i].includes('async function apiUpload') ||
      lines[i].trim() === '}' ||
      lines[i].includes('/* ================================================================')) {
    endOfFirstFunc = i - 1; // 找到第一个函数的结束位置
    break;
  }
}

console.log(`第一个函数的结束在行: ${endOfFirstFunc + 1}`);

// 删除错误的函数定义
const correctedLines = [
  ...lines.slice(0, firstFuncStart),
  ...lines.slice(endOfFirstFunc + 1)
];

// 现在修复所有使用可选链操作符的部分
const finalContent = correctedLines.join('\n').replace(/\?\./g, ' && ');

fs.writeFileSync(filePath, finalContent);
console.log('文件已修复！');