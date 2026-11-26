const express = require('express')
const multer = require('multer')
const path = require('path')
const fs = require('fs')
const crypto = require('crypto')
const { authRequired, wrap } = require('../auth')

const router = express.Router()

// 图片存储目录：容器内挂载为卷（jiayan-uploads:/app/uploads），重启/重建不丢
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads')
fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const ALLOWED = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, UPLOAD_DIR)
  },
  filename(req, file, cb) {
    const ext = ALLOWED[file.mimetype] || '.jpg'
    const name = Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex') + ext
    cb(null, name)
  },
})

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter(req, file, cb) {
    if (ALLOWED[file.mimetype]) cb(null, true)
    else cb(new Error('仅支持 jpg / png / webp 图片'))
  },
})

// POST /api/upload  菜品图片上传（任何登录成员；是否可用由菜品编辑权限控制）
router.post(
  '/',
  authRequired,
  upload.single('file'),
  wrap(async (req, res) => {
    if (!req.file) return res.status(400).json({ message: '没有收到图片文件' })
    res.status(201).json({ url: '/uploads/' + req.file.filename })
  })
)

module.exports = router
