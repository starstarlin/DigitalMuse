package com.gobestsoft.activity.biz.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.gobestsoft.common.exception.BizException;
import com.volcengine.service.visual.IVisualService;
import com.volcengine.service.visual.impl.VisualServiceImpl;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;


/**
 * 活动栏目 即梦AI模型调用
 */
@Slf4j
@Service
public class JiMengService {


    public String compositeImage(String userImageUrl, String templateImgUrl, String accessKey, String secretKey) {
        String[][] keyPairs = {
                {accessKey, secretKey},
                {"AKLTYzVkNTk3MTY0MmFlNDM1NmE0NjllZmI1ZGJjODk5ZTA", "TWpjNU1UY3dPVGMwTm1VMk5HVmxaVGhqWkRObVltTmtOMkpqWm1JeVlqWQ=="},
                {"AKLTNDIwM2M3YTU5YjkxNGQ0Yzk0YzBhMjRkYTA3NjI0MzM", "WWpVNE56RTVZMlk0TmpWaE5EZzVObUkxWmprMVltTXdObVpsTVdKa016UQ=="},
                {"AKLTZTllMjBlZTMxOGM3NDdlODkyN2RjYzBkYTFhMmI2YmU", "TVRrME16WTFPRGhoTnprek5EZGhObUppWlRjeFpHRmxPRGxpTnpNd1ptVQ=="}
        };

        Exception lastException = null;

        for (int i = 0; i < keyPairs.length; i++) {
            try {
                return executeCompositeImage(userImageUrl, templateImgUrl, keyPairs[i][0], keyPairs[i][1]);
            } catch (BizException e) {
                lastException = e;
                log.info("使用第{}组密钥调用失败--accessKey{}--- {}", i + 1,keyPairs[i][0], e.getMessage());

                // 如果不是50430错误，或者已经是最后一组密钥，则不再重试
                if (!(e.getMessage().contains("50430") || e.getMessage().contains("50400") || isRateLimitError(e)) || i == keyPairs.length - 1) {
                    throw e;
                }
                // 继续使用下一组密钥重试
                log.info("遇到50430错误，准备使用备用密钥重试");
            }
        }

        log.info("使用所有密钥都失败{}",lastException.getMessage());
        throw new BizException("网络错误，10001");
    }


    private boolean isRateLimitError(Exception e) {
        if (e instanceof BizException) {
            String message = e.getMessage();
            return message != null && (message.contains("50430") ||  message.contains("50400") ||
                    message.contains("API Concurrent Limit"));
        }
        return false;
    }


    private String executeCompositeImage(String userImageUrl, String templateImgUrl, String accessKey, String secretKey) {
        IVisualService visualService = VisualServiceImpl.getInstance();
        log.info("executeCompositeImage--accessKey--{}--secretKey--{}", accessKey, secretKey);
        visualService.setAccessKey(accessKey);
        visualService.setSecretKey(secretKey);

        JSONObject req = new JSONObject();
        req.put("req_key", "jimeng_t2i_v40");
        req.put("image_urls", new String[]{userImageUrl, templateImgUrl});
        req.put("prompt", "移除第一张图片背景，只保留清晰、完整的人物主体。确保人物边缘干净利落，包括头发丝,衣服褶皱等细节都要保留。" +
                "将第一张图片提供的人物形象自然地合成到第二张照片中，人物位置要求水平和垂直方向都居中。要求照片级真实感，专业摄影，完美匹配的光照，一致的色彩调校，精确的阴影和反射，自然的透视，细节丰富的环境，无明显的编辑痕迹，和谐的构图，8K，超细节。");
        req.put("scale", 0.5);

        try {
            JSONObject response = (JSONObject) visualService.cvSync2AsyncSubmitTask(req);
            log.info("responseBody--- {}", JSON.toJSONString(response));

            Integer code = response.getInteger("code");
            String message = response.getString("message");

            if (code != null && code == 10000 && "Success".equals(message)) {
                JSONObject data = response.getJSONObject("data");
                if (data != null) {
                    String taskId = data.getString("task_id");
                    if (taskId != null && !taskId.isEmpty()) {
                        return getResultWithRetry(taskId, accessKey, secretKey);
                    }
                }
                throw new BizException("网络错误,ERROR_CODE(10002)");
            } else {
                throw new BizException("网络错误,ERROR_CODE(" + (code != null ? code : "unknown") + ")");
            }
        } catch (Exception e) {
            if(e.getMessage().contains("50430") || e.getMessage().contains("50400") ||e.getMessage().contains("API Concurrent Limit")){
                throw new BizException(e.getMessage());
            }else{
                log.info("executeCompositeImage--BizException--accessKey:{}-getMessage:{}",accessKey, e.getMessage());
                throw new BizException("网络错误,ERROR_CODE(10003)");
            }
        }
    }

    private String getResultWithRetry(String taskId, String accessKey, String secretKey) {
        String imageUrl = "";
        int retryCount = 0;
        final int maxRetries = 15;
        final int retryInterval = 3000;

        while (retryCount < maxRetries) {
            imageUrl = getResult(taskId, accessKey, secretKey);
            if (!"error".equals(imageUrl) && !"retry".equals(imageUrl)) {
                return imageUrl;
            }
            if ("retry".equals(imageUrl)) {
                retryCount++;
                if (retryCount < maxRetries) {
                    try {
                        Thread.sleep(retryInterval);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
            } else {
                break;
            }
        }

        if (retryCount >= maxRetries) {
            log.info("获取图片结果超过最大重试次数");
            throw new BizException("网络错误,ERROR_CODE(10001)!");
        }
        return imageUrl;
    }

    private String getResult(String taskID ,String accessKey, String secretKey) {

        IVisualService visualService = VisualServiceImpl.getInstance();
        visualService.setAccessKey(accessKey);
        visualService.setSecretKey(secretKey);

        // 构造logo_info对象
        JSONObject logoInfo = new JSONObject();
        logoInfo.put("add_logo", false);     // 是否添加logo
        logoInfo.put("position", 0);        // logo位置
        logoInfo.put("language", 0);        // 语言
        logoInfo.put("opacity", 1);         // 透明度
        logoInfo.put("logo_text_content", "");  // logo文本内容

// 构造req_json对象
        JSONObject reqJson = new JSONObject();
        reqJson.put("logo_info", logoInfo);  // logo信息
        reqJson.put("return_url", true);    // 是否返回URL

        JSONObject req = new JSONObject();
        //请求Body(查看接口文档请求参数-请求示例，将请求参数内容复制到此)
        req.put("req_key", "jimeng_t2i_v40");
        req.put("task_id", taskID);
        req.put("req_json", reqJson.toJSONString());
        log.info("body--: {}", req);

        try {
            Object response = visualService.cvSync2AsyncGetResult(req);
            log.info("getResult--responseData: {}", JSON.toJSONString(response));

            // 解析response获取binary_data_base64
            JSONObject jsonResponse = (JSONObject) response;
            JSONObject data = jsonResponse.getJSONObject("data");

            String statusStr = data.getString("status");
            if ("in_queue".equals(statusStr) || "processing".equals(statusStr)) {
                log.info("getResult--任务正在处理中，状态: {}", statusStr);
                return "retry"; // 返回retry表示需要重试
            }

            JSONArray imageUrlsArray = data.getJSONArray("image_urls");

            if (imageUrlsArray != null && !imageUrlsArray.isEmpty()) {
                String imageUrl = imageUrlsArray.getString(0);
                if (imageUrl != null && !imageUrl.isEmpty()) {
                    log.info("getResult--生成的图片链接: {}", imageUrl);
                    return imageUrl; // 返回图片URL
                }
            }

            log.warn("getResult--没有找到图片数据");
            return "error";
        } catch (Exception e) {
            log.error("getResult--errorInfo: {}", e.getMessage());
            return "error";
        }
    }


}