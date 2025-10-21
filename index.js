// api/index.js - টেলিগ্রাম ওয়েবহুক হ্যান্ডলার (Vercel Serverless Function)

const admin = require('firebase-admin');
const express = require('express');
const bodyParser = require('body-parser');

// 💡 Firebase Admin SDK Configuration
// Vercel Serverless Function এ Firebase Admin SDK ব্যবহার করার জন্য, 
// আপনাকে হয় Service Account Key (JSON) এনভায়রনমেন্ট ভ্যারিয়েবল হিসেবে সেট করতে হবে,
// অথবা এই পদ্ধতিতে শুধু Database URL ব্যবহার করতে হবে (যা নিরাপত্তার জন্য আদর্শ নয়, 
// তবে আপনার ফ্রন্ট-এন্ড কোডে এটিই ব্যবহার করা হয়েছে)। 

try {
    if (!admin.apps.length) {
        // ফ্রন্ট-এন্ড থেকে পাওয়া databaseURL ব্যবহার করা হচ্ছে
        admin.initializeApp({
            databaseURL: "https://i-r-income-bot-default-rtdb.firebaseio.com" 
        });
    }
} catch (error) {
    console.error("Firebase Admin SDK Initialization Error:", error);
}

const db = admin.database();
const usersRef = db.ref('users');

const REFERRAL_BONUS = 150.00; // প্রতি রেফারেলের জন্য 150 টাকা

// --- রেফারেল লজিক ফাংশন ---
/**
 * রেফারেল বোনাস যোগ করার প্রধান ফাংশন।
 * Firebase-এ রেফারারকে 150 TK দেবে এবং রেফারেল কাউন্ট 1 বাড়াবে।
 * @param {string} referrerId - যার রেফারেল লিংক ক্লিক করে নতুন ইউজার এসেছে
 * @param {string} newUserId - নতুন ইউজারের ID
 */
async function addReferralBonus(referrerId, newUserId) {
    const referrerIdStr = String(referrerId);
    const newUserIdStr = String(newUserId);
    
    // ১. নিশ্চিত করা যে রেফারার এবং নতুন ইউজার ভিন্ন
    if (referrerIdStr === newUserIdStr) {
        return; 
    }
    
    // ২. নতুন ইউজারকে চেক করা: সে কি আগে থেকেই রেফার করা?
    const newUserSnapshot = await usersRef.child(newUserIdStr).once('value');
    if (newUserSnapshot.exists() && newUserSnapshot.val().referrer_id) {
         // যদি ইউজারটি আগে থেকেই রেফারেলের মাধ্যমে জয়েন করে থাকে, তবে আর বোনাস দেওয়া হবে না
         return; 
    }
    
    // ৩. রেফারারকে আপডেট করা (Transaction ব্যবহার করে ডেটা সংঘাত এড়ানো)
    const referrerRef = usersRef.child(referrerIdStr);
    
    await referrerRef.transaction((currentData) => {
        if (currentData === null) {
            // রেফারারকে পাওয়া যায়নি বা তার ডেটা নেই
            return; 
        }
        
        // রেফারেল সংখ্যা বাড়ানো
        currentData.referrals = (currentData.referrals || 0) + 1;
        
        // ব্যালেন্স বাড়ানো
        currentData.current_balance = (currentData.current_balance || 0) + REFERRAL_BONUS;
        
        console.log(`Referral added for ${referrerIdStr}. New balance: ${currentData.current_balance}`);
        return currentData;
    });

    // ৪. নতুন ইউজারের ডেটাবেসে ট্র্যাক করা (প্রথমবার জয়েনের সময়)
    await usersRef.child(newUserIdStr).update({
        referrer_id: referrerIdStr, 
    });
}
// ------------------------------------

// Vercel সার্ভারলেস ফাংশন হ্যান্ডলার
const app = express();
app.use(bodyParser.json());

// টেলিগ্রাম ওয়েবহুক রিকোয়েস্ট হ্যান্ডেল করা
app.post('/', async (req, res) => {
    const update = req.body;
    
    if (update && update.message) {
        const message = update.message;
        const newUserId = String(message.from.id);
        const text = message.text || '';
        
        // --- ইউজার ডেটা ইনিশিয়ালাইজেশন এবং রেফারেল লজিক ---
        
        // ১. `/start` কমান্ড এবং রেফারেল ID চেক করা
        if (text.startsWith('/start ')) {
            const parts = text.split(' ');
            if (parts.length > 1) {
                const referrerId = parts[1]; // রেফারারের ID
                try {
                    await addReferralBonus(referrerId, newUserId);
                } catch (e) {
                    console.error("Error processing referral:", e);
                }
            }
        }
        
        // ২. যদি ইউজার ডেটাবেসে না থাকে, তবে তার প্রাথমিক এন্ট্রি তৈরি করা
        const userSnapshot = await usersRef.child(newUserId).once('value');
        if (!userSnapshot.exists()) {
             usersRef.child(newUserId).set({
                 user_id: newUserId,
                 user_name: message.from.username || message.from.first_name,
                 current_balance: 0.00,
                 referrals: 0,
                 telegram_claimed: false,
                 youtube_claimed: false,
                 ads_watched_today: 0
             });
        }
        
        // --- এখানে আপনি আপনার বটের ওয়েলকাম মেসেজ পাঠানোর লজিক যোগ করতে পারেন ---
        // (যেমন, Telegram API-কে একটি HTTP রিকোয়েস্ট পাঠিয়ে)
    }

    // টেলিগ্রামকে জানাতে হবে যে রিকোয়েস্ট সফল হয়েছে
    res.status(200).send('OK');
});

// Vercel কে জানানোর জন্য ফাংশন এক্সপোর্ট করা
module.exports = app;
