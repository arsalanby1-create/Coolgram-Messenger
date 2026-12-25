import { AppLanguage, BotCardKind } from '../types/messenger';

export interface BotActionCardResult {
  kind: BotCardKind;
  title: string;
  subtitle: string;
  bodyText: string;
}

const HAFEZ_FALS: Array<{
  ghazalNo: number;
  poemFa: string;
  poemEn: string;
  poemAr: string;
  meaningFa: string;
  meaningEn: string;
  meaningAr: string;
}> = [
  {
    ghazalNo: 1,
    poemFa: 'الا یا ایها الساقی ادر کاسا و ناولها\nکه عشق آسان نمود اول ولی افتاد مشکل‌ها',
    poemEn: 'Pass round the cup, O cupbearer, and hand it to me —\nFor love seemed easy at first, then difficulties arose.',
    poemAr: 'أدرِ الكأس أيها الساقي وناولني إياها\nفقد بدا الحب سهلًا في البداية ثم ظهرت الصعاب.',
    meaningFa: 'نیت شما با صبر و توکل به نتیجه می‌رسد. در آغاز راه ممکن است مانعی باشد، اما با ثبات قدم گشایش نزدیک است.',
    meaningEn: 'Your intention will bear fruit with patience and steady effort. Early obstacles will soon clear into success.',
    meaningAr: 'ستصل غايتك بالصبر والثبات؛ قد تواجه تحديًا في البداية لكن الفرج قريب.',
  },
  {
    ghazalNo: 3,
    poemFa: 'اگر آن ترک شیرازی به دست آرد دل ما را\nبه خال هندویش بخشم سمرقند و بخارا را',
    poemEn: 'If that Shirazi beloved holds my heart in hand,\nI would give Samarkand and Bukhara for that single mole.',
    poemAr: 'إن ملك ذلك الحبيب الشيرازي قلبي\nلوهبت لخاله سمرقند وبخارى.',
    meaningFa: 'بخت و اقبال یار شماست؛ نشانه‌ای از سخاوت، محبت و خبر خوش عاطفی یا مالی در پیش دارید.',
    meaningEn: 'Good fortune favors you — generosity, warmth, and welcome news in love or work are ahead.',
    meaningAr: 'الحظ حليفك؛ هناك بشائر خير وسخاء وأخبار سارة على الصعيد العاطفي أو العملي.',
  },
  {
    ghazalNo: 8,
    poemFa: 'ساقیا برخیز و درده جام را\nخاک بر سر کن غم ایام را',
    poemEn: 'Rise, O cupbearer, and pass the brimming glass;\nCast the dust of passing sorrows to the wind.',
    poemAr: 'انهض أيها الساقي وأعطِ الكأس\nوارمِ هموم الأيام وراء ظهرك.',
    meaningFa: 'وقت رها کردن نگرانی‌های قدیمی و شروعی شاد و پرانرژی است. اتفاقات خوب در حال رقم خوردن هستند.',
    meaningEn: 'It is time to let go of old worries and step into a joyful new chapter.',
    meaningAr: 'حان وقت ترك الهموم القديمة والبدء بمرحلة مليئة بالفرح والتفاؤل.',
  },
  {
    ghazalNo: 21,
    poemFa: 'شکفته‌شد گل حمرا و گشت بلبل مست\nصلای سرخوشی ای صوفیان باده‌پرست',
    poemEn: 'The crimson rose has bloomed and the nightingale grows rapt;\nA call to joy rings out for every joyful soul.',
    poemAr: 'تفتّحت الوردة الحمراء وطار البلبل فرحًا\nهذا نداء البهجة لكل روح محبّة للحياة.',
    meaningFa: 'دوران انتظار به سر رسیده و شکوفایی کار و دلتان آغاز شده است؛ از فرصت پیش‌رو استقبال کنید.',
    meaningEn: 'Your season of waiting is over — growth and celebration are blooming right ahead.',
    meaningAr: 'انتهى وقت الانتظار وبدأ موسم الازدهار والفرح؛ اغتنم الفرصة القادمة.',
  },
  {
    ghazalNo: 35,
    poemFa: 'بیا که قصر امل سخت سست‌بنیادست\nبیار باده که بنیاد عمر بر بادست',
    poemEn: 'Come, for the palace of idle dreams stands on shifting sand;\nSeize the living moment before time slips past.',
    poemAr: 'تعالَ فقصر الآمال الواهية ضعيف الأساس\nاغتنم لحظتك الحاضرة قبل أن يمر العمر.',
    meaningFa: 'به جای حسرت گذشته یا وسواس آینده، همین امروز دست به کار شوید؛ فرصت طلایی در دستان شماست.',
    meaningEn: 'Stop overthinking yesterday or tomorrow — take practical action today while the moment is yours.',
    meaningAr: 'لا تفرط في التفكير بالماضي أو الغد، بادر بالعمل اليوم فالفرصة بين يديك.',
  },
  {
    ghazalNo: 42,
    poemFa: 'شب تاریک و بیم موج و گردابی چنین هایل\nکجا دانند حال ما سبکباران ساحل‌ها',
    poemEn: 'Dark night, fear of waves, and so terrifying a whirlpool —\nHow could those resting lightly on the shore know our state?',
    poemAr: 'ليلٌ مظلمٌ وخوفُ الموج ودوّامةٌ رهيبة\nكيف يعلم حالنا من يستريح على الساحل؟',
    meaningFa: 'ارزش تلاش خود را دست‌کم نگیرید؛ پس از این سختی، آرامش و روشنایی قطعی در انتظار شماست.',
    meaningEn: 'Do not underestimate your endurance; calm waters and clarity wait right after this storm.',
    meaningAr: 'لا تستهن بصبرك وجهدك؛ بعد هذه الصعوبة ستنعم بالسكينة والوضوح.',
  },
  {
    ghazalNo: 56,
    poemFa: 'دوش دیدم که ملایک در میخانه زدند\nگل آدم بسرشتند و به پیمانه زدند',
    poemEn: 'Last night I saw angels knock at the tavern gate;\nThey kneaded human clay and shaped it in the cup.',
    poemAr: 'رأيت البارحة الملائكة تطرق باب الميخانة\nفعجنوا طين آدم وصاغوه في الكأس.',
    meaningFa: 'نیت شما پاک و مورد عنایت است؛ دلتان را قرص نگه دارید که درِ گشایش به رویتان باز می‌شود.',
    meaningEn: 'Your intention is sincere and blessed — trust your heart, for doors are opening for you.',
    meaningAr: 'نيتك صادقة ومباركة؛ اطمئن قلبًا فالأبواب ستُفتح أمامك.',
  },
  {
    ghazalNo: 79,
    poemFa: 'عیب رندان مکن ای زاهد پاکیزه‌سرشت\nکه گناه دگران بر تو نخواهند نوشت',
    poemEn: 'Judge not the seekers, O pure-minded moralist;\nAnother’s fault will never be written on your ledger.',
    poemAr: 'لا تعِب السالكين أيها الزاهد النقي\nفلن يُكتب ذنب غيرك في صحيفتك.',
    meaningFa: 'به قضاوت و حرف دیگران بی‌اعتنا باشید و با تمرکز مسیر درست خودتان را ادامه دهید.',
    meaningEn: 'Ignore idle gossip and unfair judgment — stay focused on your own honest path.',
    meaningAr: 'تجاهل كلام الناس وأحكامهم وواصل السير في طريقك بثبات.',
  },
  {
    ghazalNo: 91,
    poemFa: 'سحر بلبل حکایت با صبا کرد\nکه عشق روی گل با ما چه‌ها کرد',
    poemEn: 'At dawn the nightingale confided to the morning breeze\nAll that devotion to the rose had worked upon its heart.',
    poemAr: 'حكى البلبل عند السحر لنسيم الصبا\nما فعله حب الوردة بقلبه الولهان.',
    meaningFa: 'راز دلتان یا پیامی که منتظرش بودید به‌زودی آشکار و شنیده می‌شود؛ پیوندها گرم‌تر خواهند شد.',
    meaningEn: 'A heartfelt message or long-awaited reply is coming soon; connections will grow warmer.',
    meaningAr: 'رسالة صادقة أو خبر تنتظره سيصل قريبًا وستزداد العلاقات دفئًا.',
  },
  {
    ghazalNo: 112,
    poemFa: 'روزگاری شد که در میخانه خدمت می‌کنم\nدر لباس فقر کار اهل دولت می‌کنم',
    poemEn: 'For ages I have served humbly at the house of wisdom;\nIn simple garb I carry out the work of kings.',
    poemAr: 'منذ زمن وأنا أخدم بتواضع في دار الحكمة\nبثوب البساطة أُنجز أعمال أصحاب الهمم.',
    meaningFa: 'تواضع و پشتکار بی‌سروصدای شما به‌زودی به جایگاه بالا و نتیجه ارزشمند می‌رسد.',
    meaningEn: 'Your quiet humility and steady work will soon bring deserved recognition and reward.',
    meaningAr: 'تواضعك واجتهادك الهادئ سيثمر قريبًا مكانة رفيعة ونتيجة طيبة.',
  },
  {
    ghazalNo: 130,
    poemFa: 'آن سیه چرده که شیرینی عالم با اوست\nچشم میگون لب خندان دل خرم با اوست',
    poemEn: 'That radiant soul who holds all sweetness in the world\nHas sparkling eyes, a smiling lip, and a joyful heart.',
    poemAr: 'ذلك الوجه المشرق الذي يحمل حلاوة العالم\nتفيض عيناه بالبِشر وقلبه بالسرور.',
    meaningFa: 'دیدار یا آشنایی خوشایندی در پیش دارید که شادی و انگیزه تازه‌ای به زندگی‌تان می‌آورد.',
    meaningEn: 'A warm meeting or joyful encounter is ahead, bringing fresh energy into your life.',
    meaningAr: 'لقاء جميل أو تعارف مفرح في طريقك يجدد في حياتك البهجة والنشاط.',
  },
  {
    ghazalNo: 145,
    poemFa: 'مژده ای دل که مسیحا نفسی می‌آید\nکه ز انفاس خوشش بوی کسی می‌آید',
    poemEn: 'Rejoice, O heart, for a healing breath is arriving,\nCarrying the fragrance of someone dear.',
    poemAr: 'أبشر يا قلبُ فإن نفسًا مُحييًا قادم\nتفوح من أنفاسه الطيبة رائحة من تحب.',
    meaningFa: 'خبر خوشی در راه است که دلتان را شاد می‌کند. امیدتان را زنده نگه دارید که روزهای بهتر نزدیک‌اند.',
    meaningEn: 'Joyful news is on the way to lift your spirits. Keep hope alive — brighter days are near.',
    meaningAr: 'خبر مفرح في طريقه إليك ليبهج قلبك؛ حافظ على الأمل فالأيام الجميلة قريبة.',
  },
  {
    ghazalNo: 164,
    poemFa: 'زلف آشفته و خوی کرده و خندان‌لب و مست\nپیرهن چاک و غزل‌خوان و صراحی در دست',
    poemEn: 'Carefree, glowing, smiling-lipped, and singing verses\nWith an open heart and song upon the tongue.',
    poemAr: 'مبتهجًا باسم الثغر يردّد الأشعار بحرية\nوقلبه مفتوح للفرح والجمال.',
    meaningFa: 'لحظات شاد و بی‌دغدغه‌ای در پیش است؛ خودتان را به خاطر مسائل کوچک سرزنش نکنید و شاد باشید.',
    meaningEn: 'Carefree, joyful moments await — stop stressing over minor details and celebrate life.',
    meaningAr: 'أيام مبهجة ومريحة بانتظارك؛ لا ترهق نفسك بالتفاصيل الصغيرة واستمتع باللحظة.',
  },
  {
    ghazalNo: 179,
    poemFa: 'دلا بسوز که سوز تو کارها بکند\nنیاز نیم‌شبی دفع صد بلا بکند',
    poemEn: 'Burn brightly, O heart, for sincere passion moves mountains;\nA quiet midnight prayer turns away a hundred storms.',
    poemAr: 'توقّد يا قلب فإن صدقك يصنع المعجزات\nودعاء السحر يدفع مئة بلاء.',
    meaningFa: 'با صداقت و دعای خیر، گره دشواری که مدت‌ها نگرانش بودید به نرمی باز خواهد شد.',
    meaningEn: 'Through sincerity and good faith, a knot that worried you for long will gently untie.',
    meaningAr: 'بالصدق والدعاء الخالص ستنفرج عقدة طال قلقك بشأنها بكل يسر.',
  },
  {
    ghazalNo: 192,
    poemFa: 'خوشا شیراز و وضع بی‌مثالش\nخداوندا نگه دار از زوالش',
    poemEn: 'How blessed is Shiraz and its matchless grace —\nMay heaven guard its beauty from decline.',
    poemAr: 'ما أجمل شيراز ووضعها الفريد\nاللهم احفظ جمالها من الزوال.',
    meaningFa: 'سفر، تغییر مکان یا تغییری مثبت در محیط زندگی و کارتان برایتان بسیار پرخیر و برکت است.',
    meaningEn: 'Travel, relocation, or a refreshing change of scenery will bring you great luck.',
    meaningAr: 'السفر أو تغيير البيئة أو مكان العمل سيكون مباركًا ومليئًا بالخير لك.',
  },
  {
    ghazalNo: 215,
    poemFa: 'در اندرون من خسته‌دل ندانم کیست\nکه من خموشم و او در فغان و در غوغاست',
    poemEn: 'I know not who dwells within my weary heart —\nI keep silent, yet it sings and calls out loud.',
    poemAr: 'لا أدري من يسكن أعماق قلبي المتعب\nفأنا صامت وهو يضجّ بالشوق والنداء.',
    meaningFa: 'به ندای درونی و شهود قلبی‌تان اعتماد کنید؛ پاسخی که می‌خواهید در وجود خودتان روشن است.',
    meaningEn: 'Trust your inner voice and intuition — the answer you are searching for is already clear inside you.',
    meaningAr: 'ثق بحدسك وصوت قلبك الداخلي؛ فالجواب الذي تبحث عنه واضح في داخلك.',
  },
  {
    ghazalNo: 229,
    poemFa: 'رسید مژده که ایام غم نخواهد ماند\nچنان نماند چنین نیز هم نخواهد ماند',
    poemEn: 'Glad tidings have arrived: days of sorrow will not stay;\nNeither past hardships nor present trials remain forever.',
    poemAr: 'وصلت البشارة أن أيام الحزن لن تدوم\nكما لم يبقَ الماضي فلن يدوم الحاضر أيضًا.',
    meaningFa: 'این فال یکی از بهترین نشانه‌های رهایی از دلتنگی است؛ ورق به نفع شما برمی‌گردد.',
    meaningEn: 'One of the brightest omens of relief — the tide is turning decisively in your favor.',
    meaningAr: 'من أجمل بشائر الفرج وزوال الهم؛ الأحوال تتبدل لصالحك قريبًا.',
  },
  {
    ghazalNo: 249,
    poemFa: 'یوسف گمگشته بازآید به کنعان غم مخور\nکلبه احزان شود روزی گلستان غم مخور',
    poemEn: 'Lost Joseph will return to Canaan — grieve not;\nThe house of sorrow will one day become a rose garden.',
    poemAr: 'سيعود يوسف المفقود إلى كنعان لا تحزن\nوسيصير بيت الأحزان روضةً غنّاء لا تحزن.',
    meaningFa: 'بسیار نیک است! دلتنگی و نگرانی پایان می‌یابد و آنچه از دست رفته یا منتظرش بودید بازمی‌گردد.',
    meaningEn: 'Highly auspicious! Worry and longing will fade, and what you waited for will return in beauty.',
    meaningAr: 'بشارة عظيمة! سيزول القلق ويعود ما طال انتظارك له بأفضل حال.',
  },
  {
    ghazalNo: 263,
    poemFa: 'بشنو این نکته که خود را ز غم آزاده کنی\nخون خوری گر طلب روزی ننهاده کنی',
    poemEn: 'Hear this wisdom to free your heart from grief:\nStraining after what is not yours only brings needless pain.',
    poemAr: 'اسمع هذه الحكمة لتحرّر نفسك من الغم\nلا تتعب قلبك في طلب ما لم يُكتب لك.',
    meaningFa: 'کمی از فشار و شتاب‌زدگی بکاهید؛ روزی و سهم حقیقی شما به‌آرامی و به موقع می‌رسد.',
    meaningEn: 'Ease up on forcing outcomes — what is meant for you will arrive calmly right on time.',
    meaningAr: 'خفّف من التوتر والاستعجال؛ نصيبك ورزقك سيأتيك في وقته المناسب.',
  },
  {
    ghazalNo: 284,
    poemFa: 'معاشران گره از زلف یار باز کنید\nشب خوشیست بدین قصه‌اش دراز کنید',
    poemEn: 'Companions, untie the knots of evening together;\nIt is a blessed night — lengthen it with joyful tales.',
    poemAr: 'يا صحبُ فكّوا عقدة المساء معًا\nإنها ليلة سعيدة فأطيلوها بالحديث الجميل.',
    meaningFa: 'دورهمی، گفتگو با عزیزان و همکاری گروهی در این روزها بهترین حال و نتیجه را رقم می‌زند.',
    meaningEn: 'Gatherings, heartfelt conversations, and teamwork bring the happiest results right now.',
    meaningAr: 'الاجتماع بالأحبة والحوار الصادق والتعاون الجماعي يجلب لك أفضل النتائج الآن.',
  },
  {
    ghazalNo: 312,
    poemFa: 'درخت دوستی بنشان که کام دل به بار آرد\nنهال دشمنی برکن که رنج بی‌شمار آرد',
    poemEn: 'Plant the tree of friendship so the heart’s wish bears fruit;\nUproot the sapling of hostility, which brings endless pain.',
    poemAr: 'اغرس شجرة الصداقة لتُثمر أمنية القلب\nواقتلع شتلة العداوة فإنها تجلب ألمًا لا ينتهي.',
    meaningFa: 'راه آشتی، مهربانی و همکاری بهترین نتیجه را برایتان می‌آورد. با نیت خیر قدم بردارید.',
    meaningEn: 'Kindness, reconciliation, and collaboration bring the best outcome right now.',
    meaningAr: 'طريق المودة والتسامح والتعاون هو أنسب خيار لك الآن لتحقيق أفضل النتائج.',
  },
  {
    ghazalNo: 334,
    poemFa: 'صبا به تهنیت پیر میفروش آمد\nکه موسم طرب و عیش و ناز و نوش آمد',
    poemEn: 'The morning breeze came bearing congratulations:\nThe season of delight, ease, and celebration has arrived.',
    poemAr: 'جاء نسيم الصبا يهنّئ الناس\nفقد حلّ موسم الفرح والبهجة والسرور.',
    meaningFa: 'جشن، موفقیت یا تبریک بزرگی در پیش دارید؛ آماده دریافت نتیجه شیرین زحماتتان باشید.',
    meaningEn: 'A celebration, milestone, or warm congratulations awaits — get ready to enjoy the reward of your efforts.',
    meaningAr: 'احتفال أو نجاح أو تهنئة قريبة بانتظارك؛ استعد لجني ثمار تعبك.',
  },
  {
    ghazalNo: 358,
    poemFa: 'همای اوج سعادت به دام ما افتد\nاگر تو را گذری بر مقام ما افتد',
    poemEn: 'The phoenix of high fortune falls gently into our hands\nWhenever your grace passes by our doorstep.',
    poemAr: 'سيقع طائر السعادة العالي في نصيبنا\nإن مرّ لطفك بمقامنا يومًا.',
    meaningFa: 'شانس بزرگ و غیرمنتظره‌ای در کمین شماست؛ قدر همراهی افراد وفادار را بدانید.',
    meaningEn: 'A rare, fortunate breakthrough is within reach — cherish loyal companions along the way.',
    meaningAr: 'حظ كبير وفرصة نادرة تقترب منك؛ قدّر وجود الأصدقاء المخلصين بجانبك.',
  },
  {
    ghazalNo: 388,
    poemFa: 'صلاح کار کجا و من خراب کجا\nببین تفاوت ره کز کجاست تا به کجا',
    poemEn: 'Where is prudent virtue and where am I, lost in wonder —\nLook how vast the distance between these two paths.',
    poemAr: 'أين صلاح الأمر وأين حالي التائه\nانظر إلى البون الشاسع بين الطريقين.',
    meaningFa: 'پیش از تصمیم نهایی با افراد آگاه مشورت کنید و احساسات را با منطق بسنجید تا بهترین مسیر را برگزینید.',
    meaningEn: 'Take a pause to reflect and seek wise counsel before your final choice — clarity comes from balance.',
    meaningAr: 'تأنَّ واستشر أهل الخبرة ووازن بين العقل والعاطفة قبل اتخاذ قرارك النهائي.',
  },
  {
    ghazalNo: 407,
    poemFa: 'حافظا علم و ادب ورز که در مجلس خاص\nهر که را نیست ادب لایق صحبت نبود',
    poemEn: 'O Hafez, cultivate wisdom and courtesy —\nIn high company, grace and knowledge open every door.',
    poemAr: 'يا حافظ تخلّق بالعلم والأدب\nففي مجالس الكبار يفتح الأدب والحكمة كل باب.',
    meaningFa: 'یادگیری یک مهارت تازه، مطالعه و گفتار سنجیده کلید موفقیت بعدی شماست.',
    meaningEn: 'Learning a new skill, thoughtful study, and diplomacy will unlock your next big success.',
    meaningAr: 'تعلّم مهارة جديدة والحكمة في الكلام هما مفتاح نجاحك القادم.',
  },
  {
    ghazalNo: 428,
    poemFa: 'فاش می‌گویم و از گفته خود دلشادم\nبنده عشقم و از هر دو جهان آزادم',
    poemEn: 'I proclaim it openly and my heart rejoices in the truth:\nI belong to love and stand free of both worlds.',
    poemAr: 'أبوح بها علنًا وقلبي مسرور بقولي\nأنا مخلص للمحبة وحرّ من قيود الدنيا.',
    meaningFa: 'با اعتمادبه‌نفس حرف دلتان را بزنید و از ترس‌های قدیمی آزاد شوید؛ صداقتتان تحسین می‌شود.',
    meaningEn: 'Speak your truth with confidence and shake off old fears — authenticity will win respect.',
    meaningAr: 'عبّر عن رأيك ومشاعرك بثقة وتحرّر من المخاوف القديمة؛ صراحتك ستنال التقدير.',
  },
  {
    ghazalNo: 455,
    poemFa: 'بگذار تا بگرییم چون ابر در بهاران\nکز سنگ ناله خیزد روز وداع یاران',
    poemEn: 'Let rain fall like spring clouds that nourish the earth,\nMaking room for fresh green growth after farewells.',
    poemAr: 'دع الغيوم الربيعية تمطر وتغسل القلوب\nليزهر الربيع من جديد بعد لحظات الوداع.',
    meaningFa: 'دل کندن از عادت یا شرایط گذشته سخت است، اما باران بهاری نوید رویش و طراوت تازه است.',
    meaningEn: 'Letting go of the past can sting, yet spring rain always heralds fresh growth and renewal.',
    meaningAr: 'ترك الماضي قد يكون صعبًا لكن أمطار الربيع تبشّر دائمًا بنمو وبداية جديدة.',
  },
  {
    ghazalNo: 486,
    poemFa: 'چرا نه در پی عزم دیار خود باشم\nچرا نه خاک سر کوی یار خود باشم',
    poemEn: 'Why should I not set out toward my true destination?\nWhy not walk steadily toward what my heart holds dear?',
    poemAr: 'لماذا لا أتوجه نحو غايتي الحقيقية\nولماذا لا أسير بثبات نحو ما يحبه قلبي؟',
    meaningFa: 'زمان بازگشت به اصل خویش، سر زدن به خانواده یا پیگیری هدف اصلی زندگی‌تان فرا رسیده است.',
    meaningEn: 'It is time to reconnect with your roots, visit loved ones, or pursue your core calling.',
    meaningAr: 'حان وقت العودة لجذورك والتواصل مع أهلك أو متابعة هدفك الأساسي في الحياة.',
  },
];

const DAILY_FACTS: Array<{ fa: string; en: string; ar: string }> = [
  {
    fa: 'عسل طبیعی تنها ماده غذایی است که هرگز فاسد نمی‌شود؛ باستان‌شناسان کوزه‌های عسل ۳۰۰۰ ساله قابل خوردن در مصر کشف کرده‌اند.',
    en: 'Natural honey never spoils — archaeologists have found 3,000-year-old jars of honey in ancient Egyptian tombs that remain edible.',
    ar: 'العسل الطبيعي هو الطعام الوحيد الذي لا يفسد أبدًا؛ فقد عُثر على جرار عسل عمرها 3000 عام في مصر ولا تزال صالحة للأكل.',
  },
  {
    fa: 'اختاپوس‌ها دارای سه قلب و خون آبی‌رنگ هستند؛ دو قلب خون را به آبشش‌ها و قلب سوم آن را در بدن پمپاژ می‌کند.',
    en: 'Octopuses have three hearts and blue blood — two hearts pump blood to the gills while the third pumps it through the body.',
    ar: 'يمتلك الأخطبوط ثلاثة قلوب ودمًا أزرق؛ قلبان يضخان الدم إلى الخياشيم والثالث يضخه إلى باقي الجسم.',
  },
  {
    fa: 'یک روز در سیاره زهره (ونوس) از یک سال آن طولانی‌تر است؛ چرخش زهره به دور خود ۲۴۳ روز زمینی طول می‌کشد.',
    en: 'A single day on Venus is longer than a year on Venus — it takes 243 Earth days to rotate once on its axis.',
    ar: 'اليوم الواحد على كوكب الزهرة أطول من سنته؛ إذ يستغرق دورانه حول نفسه 243 يومًا أرضيًا.',
  },
  {
    fa: 'درختان در جنگل از طریق شبکه قارچی زیرزمینی با یکدیگر ارتباط برقرار کرده و مواد غذایی به اشتراک می‌گذارند.',
    en: 'Forest trees communicate and share nutrients with each other through vast underground fungal networks known as the Wood Wide Web.',
    ar: 'تتواصل أشجار الغابات وتتبادل المغذيات عبر شبكات فطرية تحت الأرض تُعرف بشبكة الغابة الواسعة.',
  },
  {
    fa: 'مغز انسان با وجود اینکه تنها حدود ۲ درصد از وزن بدن را تشکیل می‌دهد، حدود ۲۰ درصد از کل انرژی بدن را مصرف می‌کند.',
    en: 'Even though the human brain makes up only about 2% of body weight, it consumes roughly 20% of the body’s total energy.',
    ar: 'رغم أن الدماغ البشري يشكل نحو 2٪ فقط من وزن الجسم، إلا أنه يستهلك قرابة 20٪ من إجمالي طاقته.',
  },
  {
    fa: 'کوسه‌ها بیش از ۴۰۰ میلیون سال است که در اقیانوس‌ها زندگی می‌کنند؛ یعنی از اولین درختان روی زمین و دایناسورها قدیمی‌ترند!',
    en: 'Sharks have existed for over 400 million years — making them older than both trees and dinosaurs.',
    ar: 'تعيش أسماك القرش في المحيطات منذ أكثر من 400 مليون سنة، أي أنها أقدم من الأشجار والديناصورات!',
  },
  {
    fa: 'سیاره زحل آن‌قدر چگالی کمی دارد که اگر وان آبی به بزرگی کافی پیدا شود، روی آب شناور می‌ماند.',
    en: 'Saturn has a lower average density than water — if there were an ocean big enough, Saturn would float in it.',
    ar: 'كثافة كوكب زحل أقل من كثافة الماء، ولو وُجد محيط ضخم بما يكفي لطفا زحل فوق سطحه.',
  },
  {
    fa: 'موزها از نظر گیاه‌شناسی جزء توت‌ها (Berries) محسوب می‌شوند، در حالی که توت‌فرنگی اصلاً توت نیست!',
    en: 'Botanically speaking, bananas are berries while strawberries are not.',
    ar: 'من الناحية النباتية يُعد الموز من التوتيات، بينما الفراولة لا تُصنّف علميًا ضمن التوت!',
  },
  {
    fa: 'اثر انگشت خرس کوآلا آن‌قدر شبیه اثر انگشت انسان است که حتی زیر میکروسکوپ هم تشخیص آن‌ها از هم دشوار است.',
    en: 'Koala fingerprints are so similar to human fingerprints that they can confuse forensic examiners even under a microscope.',
    ar: 'تشبه بصمات أصابع الكوالا بصمات الإنسان إلى حد يصعب معه التمييز بينها حتى تحت المجهر.',
  },
  {
    fa: 'روی زمین تعداد درختان (حدود ۳ تریلیون درخت) بسیار بیشتر از تعداد ستاره‌های قابل شمارش کهکشان راه شیری است.',
    en: 'There are roughly 3 trillion trees on Earth — far more than the estimated 100–400 billion stars in the Milky Way galaxy.',
    ar: 'يوجد على الأرض نحو 3 تريليون شجرة، وهو عدد يفوق بكثير عدد النجوم في مجرة درب التبانة.',
  },
  {
    fa: 'دلفین‌ها هنگام خواب تنها نیمی از مغز خود را می‌خوابانند و نیمه دیگر برای نفس کشیدن و مراقبت بیدار می‌ماند.',
    en: 'Dolphins sleep with only one half of their brain at a time so the other half keeps breathing and watching for danger.',
    ar: 'ينام الدلفين بنصف دماغه فقط بينما يبقى النصف الآخر مستيقظًا للتنفس والمراقبة.',
  },
  {
    fa: 'فلز گالیم در دمای کف دست انسان (حدود ۳۰ درجه سانتی‌گراد) ذوب می‌شود و مثل آب جاری می‌گردد.',
    en: 'Gallium is a solid metal at room temperature that melts right in the palm of your hand at around 29.8°C.',
    ar: 'معدن الغاليوم صلب في درجة حرارة الغرفة لكنه يذوب في راحة يدك عند نحو 30 درجة مئوية.',
  },
  {
    fa: 'برج ایفل در روزهای گرم تابستان به دلیل انبساط حرارتی آهن تا حدود ۱۵ سانتی‌متر بلندتر می‌شود.',
    en: 'The Eiffel Tower can grow up to 15 centimeters taller during hot summer days due to thermal expansion of its iron.',
    ar: 'يزداد ارتفاع برج إيفل نحو 15 سنتيمترًا في أيام الصيف الحارة بسبب تمدد الحديد بالحرارة.',
  },
  {
    fa: 'نور خورشید حدود ۸ دقیقه و ۲۰ ثانیه طول می‌کشد تا از سطح خورشید به چشم ما روی زمین برسد.',
    en: 'Sunlight takes about 8 minutes and 20 seconds to travel from the Sun to Earth.',
    ar: 'يستغرق ضوء الشمس قرابة 8 دقائق و20 ثانية ليصل من الشمس إلى كوكب الأرض.',
  },
  {
    fa: 'قلب نهنگ آبی به‌قدری بزرگ است که صدای تپش آن از فاصله بیش از ۳ کیلومتری زیر آب قابل شنیدن است.',
    en: 'A blue whale’s heartbeat is so powerful it can be detected from over two miles away underwater.',
    ar: 'قلب الحوت الأزرق ضخم وقوي لدرجة يمكن سماع نبضاته تحت الماء من مسافة تتجاوز ثلاثة كيلومترات.',
  },
  {
    fa: 'زنبورهای عسل می‌توانند چهره انسان‌ها را به خاطر بسپارند و از هم تشخیص دهند.',
    en: 'Honeybees can recognize and remember individual human faces.',
    ar: 'يستطيع نحل العسل التعرّف على وجوه البشر وتذكّرها بدقة.',
  },
  {
    fa: 'در فضانوردی، قد فضانوردان در ایستگاه فضایی بین‌المللی به دلیل نبود جاذبه تا ۵ سانتی‌متر بلندتر می‌شود.',
    en: 'Astronauts grow up to 5 centimeters taller in microgravity because their spinal discs expand without gravity pulling down.',
    ar: 'يزداد طول رواد الفضاء بنحو 5 سنتيمترات في الفضاء بسبب غياب الجاذبية وتمدد فقرات العمود الفقري.',
  },
  {
    fa: 'سمورهای دریایی هنگام خواب دست یکدیگر را می‌گیرند تا جریان آب آن‌ها را از هم جدا نکند.',
    en: 'Sea otters hold hands while sleeping so ocean currents don’t drift them apart.',
    ar: 'تتشابك أيدي ثعالب البحر أثناء النوم حتى لا تفرقها تيارات المحيط.',
  },
  {
    fa: 'سیاره‌های زهره و اورانوس برخلاف بقیه سیاره‌های منظومه شمسی در جهت عقربه‌های ساعت می‌چرخند.',
    en: 'Venus and Uranus spin backward compared to almost every other planet in our solar system.',
    ar: 'يدور كوكبا الزهرة وأورانوس عكس اتجاه دوران معظم كواكب المجموعة الشمسية.',
  },
  {
    fa: 'انسان به طور میانگین در طول عمر خود مسافتی معادل سه بار دور زدن کره زمین راه می‌رود.',
    en: 'An average person walks roughly the equivalent of three times around the Earth in a lifetime.',
    ar: 'يمشي الإنسان في متوسط عمره مسافة تعادل الدوران حول كوكب الأرض ثلاث مرات.',
  },
  {
    fa: 'رنگ اصلی آسمان در سیاره مریخ در هنگام غروب خورشید به جای قرمز، آبی‌رنگ دیده می‌شود!',
    en: 'Sunsets on Mars appear cool blue rather than red because fine Martian dust scatters blue light forward.',
    ar: 'يبدو غروب الشمس على كوكب المريخ باللون الأزرق بدلًا من الأحمر بسبب تشتت الضوء في غبار المريخ.',
  },
  {
    fa: 'زرافه‌ها و انسان‌ها دقیقاً تعداد یکسانی مهره در گردن خود دارند (۷ مهره)، فقط مهره‌های زرافه بسیار بلندترند.',
    en: 'Giraffes and humans have the exact same number of neck vertebrae — seven — though each giraffe bone can be 25 cm long.',
    ar: 'تمتلك الزرافة والإنسان العدد نفسه من فقرات الرقبة (7 فقرات)، لكن فقرات الزرافة أطول بكثير.',
  },
  {
    fa: 'بوی باران پس از خشکی که حس می‌کنیم نام علمی «پتریکور» (Petrichor) دارد و از روغن گیاهان و باکتری‌های خاک ایجاد می‌شود.',
    en: 'The fresh scent of rain on dry earth is called petrichor, created by plant oils and soil compounds released into the air.',
    ar: 'تُعرف رائحة المطر بعد الجفاف علميًا باسم البتريكور، وتنتج عن زيوت النباتات ومركبات التربة.',
  },
  {
    fa: 'در هر ثانیه حدود ۱۰۰ صاعقه در نقاط مختلف کره زمین به زمین برخورد می‌کند.',
    en: 'Lightning strikes the Earth roughly 100 times every single second.',
    ar: 'يضرب البرق سطح الأرض نحو 100 مرة في كل ثانية حول العالم.',
  },
  {
    fa: 'معده انسان هر ۳ تا ۴ روز یک‌بار لایه مخاطی داخلی خود را کامل بازسازی می‌کند تا اسید معده خودش را هضم نکند.',
    en: 'Your stomach replaces its protective mucus lining every few days so its own acid doesn’t digest itself.',
    ar: 'تجدد المعدة بطانتها المخاطية كل بضعة أيام حتى لا تهضم نفسها بفعل أحماضها القوية.',
  },
];

const QUOTES: Array<{ fa: string; en: string; ar: string; authorFa: string; authorEn: string; authorAr: string }> = [
  {
    fa: 'آسایش دو گیتی تفسیر این دو حرف است: با دوستان مروت، با دشمنان مدارا.',
    en: 'Peace in both worlds comes down to two things: kindness to friends and patience with rivals.',
    ar: 'راحة الدارين في كلمتين: المروءة مع الأصدقاء والمداراة مع الخصوم.',
    authorFa: 'حافظ شیرازی',
    authorEn: 'Hafez of Shiraz',
    authorAr: 'حافظ الشيرازي',
  },
  {
    fa: 'بنی‌آدم اعضای یکدیگرند، که در آفرینش ز یک گوهرند.',
    en: 'Human beings are members of a whole, in creation of one essence and soul.',
    ar: 'بنو آدم أعضاءُ جسدٍ واحد، خُلقوا في الأصل من جوهرٍ واحد.',
    authorFa: 'سعدی شیرازی',
    authorEn: 'Saadi Shirazi',
    authorAr: 'سعدي الشيرازي',
  },
  {
    fa: 'آنچه در جستجوی آنی، خودِ آن نیز در جستجوی توست.',
    en: 'What you seek is seeking you.',
    ar: 'ما تبحث عنه يبحث عنك أيضًا.',
    authorFa: 'مولانا جلال‌الدین بلخی',
    authorEn: 'Rumi',
    authorAr: 'جلال الدين الرومي',
  },
  {
    fa: 'کارهای بزرگ با استمرار قدم‌های کوچک ساخته می‌شوند، نه با یک جهش ناگهانی.',
    en: 'Great things are built through consistent small steps, not a single sudden leap.',
    ar: 'الأعمال العظيمة تُبنى بالخطوات الصغيرة المستمرة لا بقفزة واحدة.',
    authorFa: 'سخن ماندگار',
    authorEn: 'Timeless Wisdom',
    authorAr: 'حكمة خالدة',
  },
  {
    fa: 'توانا بود هر که دانا بود، ز دانش دل پیر برنا بود.',
    en: 'Whoever possesses knowledge holds strength; through wisdom, even an aging heart stays young.',
    ar: 'القوي هو العارف الحكيم، فبالعلم يتجدّد شباب القلب.',
    authorFa: 'حکیم ابوالقاسم فردوسی',
    authorEn: 'Ferdowsi',
    authorAr: 'أبو القاسم الفردوسي',
  },
  {
    fa: 'این قافله عمر عجب می‌گذرد، دریاب دمی که با طرب می‌گذرد.',
    en: 'How swiftly the caravan of life passes by — treasure every moment spent in joy.',
    ar: 'عجبًا لقافلة العمر كيف تمضي سريعًا، فاغتنم كل لحظة تمر بصفاء وفرح.',
    authorFa: 'حکیم عمر خیام',
    authorEn: 'Omar Khayyam',
    authorAr: 'عمر الخيام',
  },
  {
    fa: 'دیروز باهوش بودم و می‌خواستم دنیا را تغییر دهم؛ امروز خردمندم و دارم خودم را تغییر می‌دهم.',
    en: 'Yesterday I was clever, so I wanted to change the world. Today I am wise, so I am changing myself.',
    ar: 'بالأمس كنت ذكيًا فأردت تغيير العالم، واليوم أنا حكيم فأغيّر نفسي.',
    authorFa: 'مولانا جلال‌الدین بلخی',
    authorEn: 'Rumi',
    authorAr: 'جلال الدين الرومي',
  },
  {
    fa: 'مشک آن است که خود ببوید، نه آنکه عطار بگوید.',
    en: 'True musk proves itself by its own fragrance, not by the merchant’s boast.',
    ar: 'المسك الحقيقي يثبت نفسه بعطره لا بمدح العطّار.',
    authorFa: 'سعدی شیرازی',
    authorEn: 'Saadi Shirazi',
    authorAr: 'سعدي الشيرازي',
  },
  {
    fa: 'در میان هر دشواری، فرصتی بزرگ نهفته است.',
    en: 'In the middle of difficulty lies opportunity.',
    ar: 'في قلب كل صعوبة تكمن فرصة عظيمة.',
    authorFa: 'آلبرت اینشتین',
    authorEn: 'Albert Einstein',
    authorAr: 'ألبرت أينشتين',
  },
  {
    fa: 'خوشبختی زمانی است که اندیشه، گفتار و کردار تو با یکدیگر هماهنگ باشند.',
    en: 'Happiness is when what you think, what you say, and what you do are in harmony.',
    ar: 'السعادة هي أن يتناغم فكرك وقولك وعملك معًا.',
    authorFa: 'ماهاتما گاندی',
    authorEn: 'Mahatma Gandhi',
    authorAr: 'المهاتما غاندي',
  },
  {
    fa: 'کسی که چرایی برای زیستن دارد، تقریباً با هر چگونه‌ای کنار می‌آید.',
    en: 'He who has a why to live can bear almost any how.',
    ar: 'من يملك سببًا يعيش لأجله، يستطيع تحمّل كل الظروف.',
    authorFa: 'فریدریش نیچه',
    authorEn: 'Friedrich Nietzsche',
    authorAr: 'فريدريك نيتشه',
  },
  {
    fa: 'ما همان چیزی هستیم که مداوم تکرارش می‌کنیم؛ پس برتری یک اتفاق نیست، یک عادت است.',
    en: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.',
    ar: 'نحن ما نكرره باستمرار؛ ولذا فإن التميز عادة وليس مصادفة.',
    authorFa: 'ارسطو',
    authorEn: 'Aristotle',
    authorAr: 'أرسطو',
  },
  {
    fa: 'زمان بسیار ارزشمند است؛ آن را با زندگی کردن زندگیِ دیگران هدر ندهید.',
    en: 'Your time is limited, so don’t waste it living someone else’s life.',
    ar: 'وقتك ثمين ومحدود، فلا تهدره في عيش حياة شخص آخر.',
    authorFa: 'استیو جابز',
    authorEn: 'Steve Jobs',
    authorAr: 'ستيف جوبز',
  },
  {
    fa: 'بسیار سفر باید تا پخته شود خامی.',
    en: 'One must travel far and wide for raw youth to ripen into wisdom.',
    ar: 'لا بد من كثرة الترحال والتجارب كي ينضج المرء ويكتسب الحكمة.',
    authorFa: 'سعدی شیرازی',
    authorEn: 'Saadi Shirazi',
    authorAr: 'سعدي الشيرازي',
  },
  {
    fa: 'زیبایی زندگی به اندازه لحظه‌هایی است که نفست از شوق بند می‌آید، نه تعداد نفس‌هایی که می‌کشی.',
    en: 'Life is not measured by the breaths you take, but by the moments that take your breath away.',
    ar: 'لا يُقاس جمال الحياة بعدد الأنفاس بل باللحظات التي تأسر قلبك بروعتها.',
    authorFa: 'مایا آنجلو',
    authorEn: 'Maya Angelou',
    authorAr: 'مايا أنجلو',
  },
  {
    fa: 'وقتی نمی‌توانی جهت باد را تغییر دهی، بادبان‌هایت را طوری تنظیم کن که به مقصد برسی.',
    en: 'We cannot direct the wind, but we can adjust the sails.',
    ar: 'لا نستطيع تغيير اتجاه الريح، لكننا نملك تعديل الأشرعة لنصل إلى وجهتنا.',
    authorFa: 'ضرب‌المثل دریانوردان',
    authorEn: 'Dolly Parton / Proverb',
    authorAr: 'مثل بحري حكيم',
  },
  {
    fa: 'کیفیت زندگی تو به کیفیت افکاری بستگی دارد که در سر می‌پرورانی.',
    en: 'The happiness of your life depends upon the quality of your thoughts.',
    ar: 'جودة وسعادة حياتك تعتمد على نوعية الأفكار التي تغذي بها عقلك.',
    authorFa: 'مارکوس اورلیوس',
    authorEn: 'Marcus Aurelius',
    authorAr: 'ماركوس أوريليوس',
  },
  {
    fa: 'اگر می‌خواهی سریع بروی، تنها برو؛ اگر می‌خواهی دور بروی، با هم بروید.',
    en: 'If you want to go fast, go alone. If you want to go far, go together.',
    ar: 'إن أردت أن تسرع فامشِ وحدك، وإن أردت أن تصل بعيدًا فامشوا معًا.',
    authorFa: 'ضرب‌المثل آفریقایی',
    authorEn: 'African Proverb',
    authorAr: 'مثل أفريقي',
  },
  {
    fa: 'بهترین زمان برای کاشتن یک درخت ۲۰ سال پیش بود؛ دومین بهترین زمان همین امروز است.',
    en: 'The best time to plant a tree was 20 years ago. The second best time is now.',
    ar: 'أفضل وقت لغرس شجرة كان قبل عشرين عامًا، وثاني أفضل وقت هو اليوم.',
    authorFa: 'ضرب‌المثل کهن',
    authorEn: 'Ancient Proverb',
    authorAr: 'حكمة قديمة',
  },
  {
    fa: 'خشم با دیوانگی آغاز می‌شود و با پشیمانی پایان می‌یابد.',
    en: 'Anger begins with folly, and ends with repentance.',
    ar: 'يبدأ الغضب بالتهوّر وينتهي بالندم.',
    authorFa: 'فیثاغورس',
    authorEn: 'Pythagoras',
    authorAr: 'فيثاغورس',
  },
  {
    fa: 'هرگز از شکست نترس؛ شکست یعنی حالا باهوش‌تر از قبل دوباره شروع کنی.',
    en: 'Failure is simply the opportunity to begin again, this time more intelligently.',
    ar: 'الفشل هو مجرد فرصة لتبدأ من جديد، ولكن هذه المرة بذكاء أكبر.',
    authorFa: 'هنری فورد',
    authorEn: 'Henry Ford',
    authorAr: 'هنري فورد',
  },
  {
    fa: 'تا زمانی که به حرکت ادامه دهی، مهم نیست چقدر آهسته پیش می‌روی.',
    en: 'It does not matter how slowly you go as long as you do not stop.',
    ar: 'لا يهم مدى بطئك في التقدّم ما دمت لا تتوقف عن السير.',
    authorFa: 'کنفوسیوس',
    authorEn: 'Confucius',
    authorAr: 'كونفوشيوس',
  },
  {
    fa: 'تو قطره‌ای در اقیانوس نیستی؛ تو تمام اقیانوس در یک قطره‌ای.',
    en: 'You are not a drop in the ocean. You are the entire ocean in a drop.',
    ar: 'أنت لست قطرة في المحيط، بل أنت المحيط كلّه في قطرة واحدة.',
    authorFa: 'مولانا جلال‌الدین بلخی',
    authorEn: 'Rumi',
    authorAr: 'جلال الدين الرومي',
  },
  {
    fa: 'چشم‌ها را باید شست، جور دیگر باید دید.',
    en: 'Wash your eyes fresh — look at the world anew.',
    ar: 'اغسل عينيك وانظر إلى الحياة بزاوية جديدة متفائلة.',
    authorFa: 'سهراب سپهری',
    authorEn: 'Sohrab Sepehri',
    authorAr: 'سهراب سبهري',
  },
];

const CHOICES: Array<{ fa: string; en: string; ar: string }> = [
  { fa: '✅ قطعاً انجامش بده — زمانش رسیده!', en: '✅ Definitely go for it — the timing is right!', ar: '✅ بالتأكيد افعلها — حان الوقت المناسب!' },
  { fa: '⏳ کمی بیشتر صبر کن و دوباره بسنج.', en: '⏳ Wait a little longer and reassess.', ar: '⏳ انتظر قليلًا وأعد التقييم.' },
  { fa: '🌟 نتیجه عالی خواهد شد، با اطمینان پیش برو.', en: '🌟 Great outcome ahead — move forward with confidence.', ar: '🌟 نتيجة رائعة في انتظارك — تقدّم بثقة.' },
  { fa: '🤝 با یک دوست معتمد مشورت کن، بعد تصمیم بگیر.', en: '🤝 Consult a trusted friend first, then decide.', ar: '🤝 استشر صديقًا موثوقًا أولًا ثم قرّر.' },
  { fa: '🔄 فعلاً مسیر دیگری را امتحان کن.', en: '🔄 Try a different path for now.', ar: '🔄 جرّب مسارًا آخر في الوقت الحالي.' },
  { fa: '🎯 همه نشانه‌ها به نفع توست!', en: '🎯 All signs point in your favor!', ar: '🎯 كل المؤشرات في صالحك!' },
  { fa: '🚀 بدون تردید همین امروز شروع کن.', en: '🚀 Start today without hesitation!', ar: '🚀 ابدأ اليوم دون تردد!' },
  { fa: '🧘 امشب استراحت کن و فردا با ذهن روشن تصمیم بگیر.', en: '🧘 Sleep on it tonight and decide with a fresh mind tomorrow.', ar: '🧘 استرح الليلة وقرّر غدًا بذهن صافٍ.' },
  { fa: '💡 یک گزینه سوم و خلاقانه‌تر هم وجود دارد، به آن فکر کن.', en: '💡 There is a smarter third option — look closer before choosing.', ar: '💡 هناك خيار ثالث أذكى؛ فكّر به قبل الحسم.' },
  { fa: '⚡ خیلی خوب پیش می‌رود، فقط عجله نکن.', en: '⚡ It will go well — just pace yourself.', ar: '⚡ الأمور تسير بشكل ممتاز، فقط لا تتعجّل.' },
  { fa: '🛡️ فعلاً دست نگه دار؛ ریسکش از سودش بیشتر است.', en: '🛡️ Hold back for now — the risk outweighs the reward.', ar: '🛡️ تريّث الآن؛ المخاطرة أكبر من الفائدة.' },
  { fa: '🎁 یک غافلگیری خوشایند در این انتخاب نهفته است!', en: '🎁 A pleasant surprise awaits behind this choice!', ar: '🎁 مفاجأة سارة تنتظرك في هذا الخيار!' },
  { fa: '📋 اول جوانب مالی و زمانی آن را بنویس، بعد اقدام کن.', en: '📋 Map out the time and cost first, then commit.', ar: '📋 خطّط للوقت والتكلفة أولًا ثم ابدأ.' },
  { fa: '🌊 جریان را رها کن تا خودش بهترین راه را نشان بدهد.', en: '🌊 Let things unfold naturally for a couple of days.', ar: '🌊 دع الأمور تسير بسلاسة ليومين وستتضح الرؤية.' },
  { fa: '🔥 شانس پیروزی بسیار بالاست — صددرصد ارزشش را دارد.', en: '🔥 Odds of success are high — 100% worth it!', ar: '🔥 فرص النجاح عالية جدًا — تستحق التجربة!' },
  { fa: '🧩 هنوز تمام اطلاعات را نداری؛ کمی تحقیق کن.', en: '🧩 You don’t have the full picture yet — gather more details.', ar: '🧩 لم تكتمل الصورة لديك بعد؛ ابحث قليلًا أولًا.' },
  { fa: '🌈 نتیجه متفاوت‌تر از تصورت ولی بسیار مثبت است.', en: '🌈 The outcome may surprise you in a wonderful way.', ar: '🌈 النتيجة مختلفة عن توقعك لكنها إيجابية جدًا.' },
  { fa: '🕰️ تا پایان هفته صبر کن، نشانه واضح‌تری می‌بینی.', en: '🕰️ Wait until the end of the week for a clearer sign.', ar: '🕰️ انتظر حتى نهاية الأسبوع لترى إشارة أوضح.' },
  { fa: '💪 با پشتکار کامل انجامش بده؛ نتیجه‌اش ماندگار است.', en: '💪 Go all in with full focus — the payoff lasts.', ar: '💪 أقدم عليها بكل عزيمة فالأثر سيبقى طويلًا.' },
  { fa: '🌿 گزینه ساده‌تر و آرام‌تر را انتخاب کن.', en: '🌿 Choose the calmer, simpler path this time.', ar: '🌿 اختر الطريق الأبسط والأكثر راحة هذه المرة.' },
  { fa: '🎲 نصف راه را الان برو، بقیه را بر اساس نتیجه بسنج.', en: '🎲 Test the waters with a small step first.', ar: '🎲 ابدأ بخطوة صغيرة للتجربة ثم قرّر البقية.' },
  { fa: '✨ قلب خودت جواب درست را می‌داند؛ از همان پیروی کن!', en: '✨ Your gut already knows the right answer — trust it!', ar: '✨ قلبك يعرف الإجابة الصحيحة بالفعل — اتبعه!' },
];

const shuffleQueues = new Map<string, number[]>();
const lastPickedIndex = new Map<string, number>();

function pickNonRepeating<T>(poolKey: string, arr: T[]): T {
  if (arr.length <= 1) return arr[0];

  let queue = shuffleQueues.get(poolKey);
  if (!queue || queue.length === 0) {
    const indices = Array.from({ length: arr.length }, (_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const prevLast = lastPickedIndex.get(poolKey);
    if (prevLast !== undefined && indices.length > 1 && indices[0] === prevLast) {
      const swapIdx = 1 + Math.floor(Math.random() * (indices.length - 1));
      [indices[0], indices[swapIdx]] = [indices[swapIdx], indices[0]];
    }
    queue = indices;
    shuffleQueues.set(poolKey, queue);
  }

  const chosenIndex = queue.shift()!;
  lastPickedIndex.set(poolKey, chosenIndex);
  return arr[chosenIndex];
}

export function runBotAction(kind: BotCardKind, lang: AppLanguage, question?: string): BotActionCardResult {
  if (kind === 'fal') {
    const fal = pickNonRepeating('fal', HAFEZ_FALS);
    const title =
      lang === 'fa'
        ? `📜 فال حافظ (غزل ${fal.ghazalNo})`
        : lang === 'ar'
        ? `📜 فأل حافظ (غزل ${fal.ghazalNo})`
        : `📜 Hafez Oracle (Ghazal #${fal.ghazalNo})`;
    const subtitle =
      lang === 'fa' ? 'ربات فال و شعر پارسی' : lang === 'ar' ? 'بوت الفأل والشعر' : 'Hafez Poetry Oracle';
    const poem = lang === 'fa' ? fal.poemFa : lang === 'ar' ? fal.poemAr : fal.poemEn;
    const meaning = lang === 'fa' ? fal.meaningFa : lang === 'ar' ? fal.meaningAr : fal.meaningEn;
    const labelMeaning = lang === 'fa' ? 'تفسیر فال:' : lang === 'ar' ? 'التفسير:' : 'Interpretation:';
    return {
      kind: 'fal',
      title,
      subtitle,
      bodyText: `${poem}\n\n✨ ${labelMeaning} ${meaning}`,
    };
  }

  if (kind === 'fact') {
    const fact = pickNonRepeating('fact', DAILY_FACTS);
    return {
      kind: 'fact',
      title: lang === 'fa' ? '🧠 دانستنی علمی روز' : lang === 'ar' ? '🧠 معلومة اليوم' : '🧠 Daily Science Fact',
      subtitle: lang === 'fa' ? 'ربات دانستنی‌ها' : lang === 'ar' ? 'بوت الحقائق' : 'Knowledge Bot',
      bodyText: lang === 'fa' ? fact.fa : lang === 'ar' ? fact.ar : fact.en,
    };
  }

  if (kind === 'quote') {
    const quote = pickNonRepeating('quote', QUOTES);
    const text = lang === 'fa' ? quote.fa : lang === 'ar' ? quote.ar : quote.en;
    const author = lang === 'fa' ? quote.authorFa : lang === 'ar' ? quote.authorAr : quote.authorEn;
    return {
      kind: 'quote',
      title: lang === 'fa' ? '💎 سخن ماندگار' : lang === 'ar' ? '💎 حكمة اليوم' : '💎 Quote of the Moment',
      subtitle: author,
      bodyText: `«${text}»`,
    };
  }

  if (kind === 'choice') {
    const choice = pickNonRepeating('choice', CHOICES);
    const answer = lang === 'fa' ? choice.fa : lang === 'ar' ? choice.ar : choice.en;
    const qPrefix = question?.trim()
      ? (lang === 'fa' ? `سؤال: ${question.trim()}\n\n` : lang === 'ar' ? `السؤال: ${question.trim()}\n\n` : `Question: ${question.trim()}\n\n`)
      : '';
    return {
      kind: 'choice',
      title: lang === 'fa' ? '🔮 گوی تصمیم‌گیر' : lang === 'ar' ? '🔮 كرة القرار السحرية' : '🔮 Magic Decision Bot',
      subtitle: lang === 'fa' ? 'پاسخ شانس و مشورت' : lang === 'ar' ? 'مستشار القرار السريع' : 'Quick Decision Helper',
      bodyText: `${qPrefix}${answer}`,
    };
  }

  return {
    kind: 'help',
    title: lang === 'fa' ? '🤖 راهنمای دستورات ربات' : lang === 'ar' ? '🤖 دليل أوامر البوت' : '🤖 Bot Commands Guide',
    subtitle: 'CoolGram Mini-Apps',
    bodyText:
      lang === 'fa'
        ? 'از دستورات زیر در هر گفتگو استفاده کنید:\n/fal — گرفتن فال حافظ با تفسیر (۲۸ غزل متنوع)\n/fact — دانستنی شگفت‌انگیز روز (۲۵ دانستنی)\n/quote — سخن ماندگار بزرگان (۲۴ سخن)\n/choice [سؤال] — کمک در تصمیم‌گیری (۲۲ پاسخ متنوع)'
        : lang === 'ar'
        ? 'استخدم الأوامر التالية في أي محادثة:\n/fal — فأل حافظ مع التفسير (28 غزلًا)\n/fact — معلومة علمية سريعة (25 معلومة)\n/quote — حكمة اليوم (24 حكمة)\n/choice [سؤال] — مساعد القرار (22 إجابة)'
        : 'Use these slash commands in any chat:\n/fal — Hafez Poetry Fortune (28 Ghazals)\n/fact — Daily Science Fact (25 facts)\n/quote — Timeless Wisdom Quote (24 quotes)\n/choice [question] — Magic Decision Helper (22 answers)',
  };
}

export function parseSlashBotCommand(
  rawText: string,
  lang: AppLanguage
): BotActionCardResult | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('/')) return null;
  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const rest = parts.slice(1).join(' ');

  if (cmd === '/fal' || cmd === '/hafez') return runBotAction('fal', lang);
  if (cmd === '/fact' || cmd === '/info') return runBotAction('fact', lang);
  if (cmd === '/quote' || cmd === '/wisdom') return runBotAction('quote', lang);
  if (cmd === '/choice' || cmd === '/choose' || cmd === '/8ball') return runBotAction('choice', lang, rest);
  if (cmd === '/bot' || cmd === '/bots' || cmd === '/help') return runBotAction('help', lang);
  return null;
}

export function containsExternalLink(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  return (
    /https?:\/\/[^\s]+/i.test(clean) ||
    /\bwww\.[a-z0-9-]+(\.[a-z]{2,})+/i.test(clean) ||
    /\b(t\.me|telegram\.me|wa\.me|bit\.ly|tinyurl\.com)\/[^\s]+/i.test(clean) ||
    /tg:\/\/[^\s]+/i.test(clean) ||
    /\?join=[a-z0-9_-]{4,}/i.test(clean) ||
    /\b[a-z0-9-]{2,}\.(com|ir|net|org|io|app|me|co|xyz)\b(\/[^\s]*)?/i.test(clean)
  );
}

export function formatWelcomeBotText(params: {
  displayName: string;
  chatTitle: string;
  customTemplate?: string;
  lang: AppLanguage;
}): string {
  const name = params.displayName.trim() || (params.lang === 'fa' ? 'کاربر گرامی' : 'Friend');
  const template = (params.customTemplate || '').trim();
  if (template) {
    return template
      .replace(/\{name\}/gi, name)
      .replace(/\{group\}/gi, params.chatTitle || 'CoolGram')
      .slice(0, 400);
  }
  if (params.lang === 'fa') {
    return `سلام ${name} عزیز! به گروه «${params.chatTitle}» خوش آمدید 🌟 لطفاً قوانین گروه را رعایت کنید.`;
  }
  if (params.lang === 'ar') {
    return `مرحبًا ${name}! أهلاً بك في مجموعة «${params.chatTitle}» 🌟 نتمنى لك وقتًا ممتعًا.`;
  }
  return `Welcome ${name} to "${params.chatTitle}"! 🌟 Glad to have you here.`;
}
