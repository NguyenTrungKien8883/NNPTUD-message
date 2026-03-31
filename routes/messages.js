var express = require("express");
var router = express.Router();

let messageModel = require("../schemas/messages");
let { CheckLogin } = require('../utils/authHandler')
let { uploadImage } = require('../utils/uploadHandler')

router.get('/:userID', CheckLogin, async function (req, res, next) {
    try {
        let currentUserId = req.user._id;
        let targetUserId = req.params.userID;

        let messages = await messageModel.find({
            $or: [
                { from: currentUserId, to: targetUserId },
                { from: targetUserId, to: currentUserId }
            ]
        })
        .sort({ createdAt: 1 })                    // sắp xếp theo thời gian cũ -> mới
        .populate('from', 'username fullName avatarUrl')
        .populate('to', 'username fullName avatarUrl');

        res.send(messages);
    } catch (error) {
        res.status(400).send({ message: error.message });
    }
});

router.post('/', CheckLogin, uploadImage.single('file'), async function (req, res, next) {
    try {
        let currentUserId = req.user._id;
        let { to, type } = req.body;

        if (!to || !type) {
            return res.status(400).send({ message: "Thiếu 'to' hoặc 'type'" });
        }

        let messageText;
        if (type === 'text') {
            if (!req.body.text || req.body.text.trim() === '') {
                return res.status(400).send({ message: "Text không được để trống" });
            }
            messageText = req.body.text;
        } 
        else if (type === 'file') {
            if (!req.file) {
                return res.status(400).send({ message: "Phải đính kèm file khi type = file" });
            }
            messageText = req.file.filename;   // client sẽ dùng: /api/v1/upload/{filename}
        } 
        else {
            return res.status(400).send({ message: "type chỉ được là 'text' hoặc 'file'" });
        }

        let newMessage = new messageModel({
            from: currentUserId,
            to: to,
            messageContent: {
                type: type,
                text: messageText
            }
        });

        await newMessage.save();

        // populate để trả về thông tin đẹp
        let populated = await messageModel.findById(newMessage._id)
            .populate('from', 'username fullName avatarUrl')
            .populate('to', 'username fullName avatarUrl');

        res.send(populated);
    } catch (error) {
        res.status(400).send({ message: error.message });
    }
});

router.get('/', CheckLogin, async function (req, res, next) {
    try {
        let currentUserId = req.user._id;

        let conversations = await messageModel.aggregate([
            {
                $match: {
                    $or: [
                        { from: currentUserId },
                        { to: currentUserId }
                    ]
                }
            },
            { $sort: { createdAt: -1 } },
            {
                $group: {
                    _id: {
                        $cond: [
                            { $eq: ["$from", currentUserId] },
                            "$to",
                            "$from"
                        ]
                    },
                    lastMessage: { $first: "$$ROOT" }
                }
            },
            {
                $lookup: {
                    from: "users",
                    localField: "_id",
                    foreignField: "_id",
                    as: "partner"
                }
            },
            { $unwind: "$partner" },
            {
                $project: {
                    partner: {
                        _id: "$partner._id",
                        username: "$partner.username",
                        fullName: "$partner.fullName",
                        avatarUrl: "$partner.avatarUrl"
                    },
                    lastMessage: {
                        _id: "$lastMessage._id",
                        messageContent: "$lastMessage.messageContent",
                        createdAt: "$lastMessage.createdAt"
                    }
                }
            },
            { $sort: { "lastMessage.createdAt": -1 } }   // sắp xếp theo tin nhắn mới nhất
        ]);

        res.send(conversations);
    } catch (error) {
        res.status(400).send({ message: error.message });
    }
});

module.exports = router;