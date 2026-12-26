// Terms of Use and Privacy Policy, in the three languages of the site.
// Each document: { title, updated, intro, sections: [{ id, title, body: [paragraph | { list: [...] }] }] }
// {email} is replaced by the support address when the page is shown.
//
// Keep it true to what the product does. Have a Lebanese lawyer review it before the site goes public,
// and change UPDATED whenever the text changes.

export const UPDATED = '2026-12-27';

const terms = {
  en: {
    title: 'Terms of Use',
    intro: 'These terms explain the rules for using ClinicFinder, the website that helps people in Lebanon find doctors and clinics, book appointments and receive digital prescriptions. By creating an account or using the site, you agree to them. Please read them together with our Privacy Policy.',
    sections: [
      { id: 'service', title: 'What ClinicFinder is', body: [
        'ClinicFinder is a directory and booking platform. It connects patients with doctors and shows clinics and hospitals across Lebanon.',
        'ClinicFinder is not a healthcare provider. We do not give medical advice, diagnoses or treatment. Doctors who use ClinicFinder are independent professionals and are solely responsible for the care they provide.',
      ] },
      { id: 'emergencies', title: 'Not for emergencies', body: [
        'Never use ClinicFinder in a medical emergency. Call 140 (Lebanese Red Cross) or go to the nearest emergency department.',
      ] },
      { id: 'accounts', title: 'Your account', body: [
        { list: [
          'You must give accurate information and keep it up to date, including your email address, which you confirm with a code.',
          'You must be at least 18 years old to create an account. A parent or legal guardian can book for a child from their own account.',
          'Keep your password secret. You are responsible for what happens under your account; tell us at once at {email} if you think someone else used it.',
          'One person, one account. Accounts may not be sold or shared.',
        ] },
      ] },
      { id: 'doctors', title: 'Doctors', body: [
        'Doctors must hold a valid registration with the Lebanese Order of Physicians. Their profile only becomes visible to patients after an administrator has checked the license number they gave.',
        'This check is an extra safeguard, not a guarantee: a doctor remains responsible for the accuracy of their profile, their fees, their opening hours and their professional conduct, and must keep their availability up to date.',
      ] },
      { id: 'bookings', title: 'Appointments', body: [
        { list: [
          'A booking is a request until the doctor confirms it, unless the doctor accepts bookings automatically.',
          'Please cancel or reschedule as early as you can, so the time can go to another patient. Cancelling less than 24 hours before the visit is recorded as a late cancellation, and some clinics may charge a fee for it.',
          'Consultation fees are shown for information and are paid directly to the doctor or clinic, not through ClinicFinder.',
          'A doctor may decline or cancel a booking; you are notified when this happens.',
        ] },
      ] },
      { id: 'prescriptions', title: 'Digital prescriptions', body: [
        'Doctors can issue prescriptions through ClinicFinder. Each one carries a verification code that a pharmacy can check on our Verify page. Prescriptions are written by the doctor alone; questions about a treatment must go to them or to a pharmacist.',
      ] },
      { id: 'reviews', title: 'Ratings and reviews', body: [
        'After a completed visit, a patient can rate the doctor from 1 to 5 stars and add a comment. Reviews are public and show your first name and the initial of your last name.',
        { list: [
          'Be honest and respectful, and describe your own experience.',
          'Do not include medical details, phone numbers or other personal information about you or anyone else.',
          'No insults, threats, discrimination, advertising or fake reviews.',
        ] },
        'Administrators may hide a review that breaks these rules. A hidden review is no longer shown nor counted in the doctor’s rating, and its author is told why.',
      ] },
      { id: 'conduct', title: 'Acceptable use', body: [
        'Do not misuse the service: no false bookings, no attempts to access other people’s data, no automated scraping, and nothing that disrupts the site or breaks Lebanese law.',
      ] },
      { id: 'maps', title: 'Clinic information and maps', body: [
        'Clinic and hospital locations come from OpenStreetMap (© OpenStreetMap contributors, Open Database License) and from administrators. We try to keep them correct but cannot guarantee that every address, phone number or opening hour is up to date: please confirm with the clinic before travelling.',
      ] },
      { id: 'suspension', title: 'Suspension and closing your account', body: [
        'We may suspend or close an account that breaks these terms; its future appointments are then cancelled and the other party is informed. You can delete your own account at any time in Settings.',
      ] },
      { id: 'liability', title: 'Responsibility', body: [
        'We work to keep ClinicFinder available and accurate, but the service is provided as it is. To the extent permitted by law, ClinicFinder is not responsible for the medical care given by doctors, for a doctor’s or clinic’s decisions, or for losses caused by information that a doctor, clinic or third party provided.',
      ] },
      { id: 'changes', title: 'Changes to these terms', body: [
        'We may update these terms. The date at the top shows the latest version; if a change is important, we will tell you by email or in the app before it applies.',
      ] },
      { id: 'law', title: 'Applicable law', body: [
        'These terms are governed by Lebanese law. Any dispute that cannot be settled amicably will be brought before the competent courts of Beirut.',
      ] },
      { id: 'contact', title: 'Contact', body: ['Questions about these terms: {email}.'] },
    ],
  },
  fr: {
    title: 'Conditions d’utilisation',
    intro: 'Ces conditions fixent les règles d’utilisation de ClinicFinder, le site qui aide les personnes au Liban à trouver des médecins et des cliniques, à prendre rendez-vous et à recevoir des ordonnances numériques. En créant un compte ou en utilisant le site, vous les acceptez. Lisez-les avec notre Politique de confidentialité.',
    sections: [
      { id: 'service', title: 'Ce qu’est ClinicFinder', body: [
        'ClinicFinder est un annuaire et une plateforme de prise de rendez-vous. Il met en relation patients et médecins et présente les cliniques et hôpitaux du Liban.',
        'ClinicFinder n’est pas un prestataire de soins. Nous ne donnons ni avis médical, ni diagnostic, ni traitement. Les médecins inscrits sont des professionnels indépendants, seuls responsables des soins qu’ils prodiguent.',
      ] },
      { id: 'emergencies', title: 'Pas pour les urgences', body: [
        'N’utilisez jamais ClinicFinder en cas d’urgence médicale. Appelez le 140 (Croix-Rouge libanaise) ou rendez-vous aux urgences les plus proches.',
      ] },
      { id: 'accounts', title: 'Votre compte', body: [
        { list: [
          'Vous devez fournir des informations exactes et les tenir à jour, y compris votre adresse e-mail, que vous confirmez par un code.',
          'Vous devez avoir au moins 18 ans pour créer un compte. Un parent ou tuteur légal peut prendre rendez-vous pour un enfant depuis son propre compte.',
          'Gardez votre mot de passe secret. Vous êtes responsable de ce qui se passe sur votre compte ; prévenez-nous immédiatement à {email} si vous pensez qu’une autre personne l’a utilisé.',
          'Une personne, un compte. Les comptes ne peuvent être ni vendus ni partagés.',
        ] },
      ] },
      { id: 'doctors', title: 'Médecins', body: [
        'Les médecins doivent être inscrits à l’Ordre des médecins du Liban. Leur profil n’est visible par les patients qu’après vérification par un administrateur du numéro d’inscription fourni.',
        'Cette vérification est une précaution supplémentaire, pas une garantie : le médecin reste responsable de l’exactitude de son profil, de ses tarifs, de ses horaires et de sa conduite professionnelle, et doit tenir ses disponibilités à jour.',
      ] },
      { id: 'bookings', title: 'Rendez-vous', body: [
        { list: [
          'Une réservation est une demande jusqu’à sa confirmation par le médecin, sauf si celui-ci accepte les réservations automatiquement.',
          'Annulez ou déplacez le plus tôt possible pour libérer le créneau. Une annulation moins de 24 heures avant la consultation est enregistrée comme tardive, et certaines cliniques peuvent la facturer.',
          'Les tarifs affichés sont indicatifs et se règlent directement au médecin ou à la clinique, pas via ClinicFinder.',
          'Un médecin peut refuser ou annuler une réservation ; vous en êtes informé.',
        ] },
      ] },
      { id: 'prescriptions', title: 'Ordonnances numériques', body: [
        'Les médecins peuvent émettre des ordonnances via ClinicFinder. Chacune porte un code qu’une pharmacie peut vérifier sur notre page Vérifier. L’ordonnance relève du seul médecin ; toute question sur un traitement doit lui être adressée ou à un pharmacien.',
      ] },
      { id: 'reviews', title: 'Notes et avis', body: [
        'Après une consultation terminée, le patient peut noter le médecin de 1 à 5 étoiles et ajouter un commentaire. Les avis sont publics et affichent votre prénom et l’initiale de votre nom.',
        { list: [
          'Soyez honnête et respectueux, et décrivez votre propre expérience.',
          'N’indiquez ni détails médicaux, ni numéros de téléphone, ni autres informations personnelles vous concernant ou concernant autrui.',
          'Ni insultes, ni menaces, ni discrimination, ni publicité, ni faux avis.',
        ] },
        'Les administrateurs peuvent masquer un avis qui enfreint ces règles. Un avis masqué n’est plus affiché ni pris en compte dans la note du médecin, et son auteur est informé du motif.',
      ] },
      { id: 'conduct', title: 'Usage acceptable', body: [
        'N’abusez pas du service : pas de fausses réservations, pas de tentative d’accès aux données d’autrui, pas d’extraction automatisée, rien qui perturbe le site ou enfreint la loi libanaise.',
      ] },
      { id: 'maps', title: 'Informations sur les cliniques et cartes', body: [
        'Les emplacements des cliniques et hôpitaux proviennent d’OpenStreetMap (© contributeurs OpenStreetMap, licence ODbL) et des administrateurs. Nous veillons à leur exactitude sans pouvoir garantir que chaque adresse, numéro ou horaire est à jour : vérifiez auprès de la clinique avant de vous déplacer.',
      ] },
      { id: 'suspension', title: 'Suspension et fermeture du compte', body: [
        'Nous pouvons suspendre ou fermer un compte qui enfreint ces conditions ; ses rendez-vous à venir sont alors annulés et l’autre partie est prévenue. Vous pouvez supprimer votre compte à tout moment dans les Paramètres.',
      ] },
      { id: 'liability', title: 'Responsabilité', body: [
        'Nous faisons notre possible pour que ClinicFinder soit disponible et exact, mais le service est fourni tel quel. Dans les limites permises par la loi, ClinicFinder n’est pas responsable des soins prodigués par les médecins, des décisions d’un médecin ou d’une clinique, ni des pertes dues à des informations fournies par un médecin, une clinique ou un tiers.',
      ] },
      { id: 'changes', title: 'Modifications', body: [
        'Nous pouvons mettre à jour ces conditions. La date en haut indique la version en vigueur ; en cas de changement important, nous vous prévenons par e-mail ou dans l’application avant son entrée en vigueur.',
      ] },
      { id: 'law', title: 'Droit applicable', body: [
        'Ces conditions sont régies par le droit libanais. Tout litige qui ne peut être réglé à l’amiable sera porté devant les tribunaux compétents de Beyrouth.',
      ] },
      { id: 'contact', title: 'Contact', body: ['Questions sur ces conditions : {email}.'] },
    ],
  },
  ar: {
    title: 'شروط الاستخدام',
    intro: 'توضّح هذه الشروط قواعد استخدام ClinicFinder، الموقع الذي يساعد الناس في لبنان على إيجاد الأطباء والعيادات وحجز المواعيد والحصول على وصفات طبية رقمية. بإنشائك حسابًا أو استخدامك الموقع، فإنك توافق عليها. يُرجى قراءتها مع سياسة الخصوصية.',
    sections: [
      { id: 'service', title: 'ما هو ClinicFinder', body: [
        'ClinicFinder دليل ومنصّة لحجز المواعيد. يربط المرضى بالأطباء ويعرض العيادات والمستشفيات في كل لبنان.',
        'ClinicFinder ليس مقدّم رعاية صحية. لا نقدّم استشارات طبية أو تشخيصًا أو علاجًا. الأطباء المسجّلون مهنيون مستقلون، وهم وحدهم المسؤولون عن الرعاية التي يقدّمونها.',
      ] },
      { id: 'emergencies', title: 'ليس للحالات الطارئة', body: [
        'لا تستخدم ClinicFinder أبدًا في حالة طبية طارئة. اتصل بالرقم 140 (الصليب الأحمر اللبناني) أو توجّه إلى أقرب قسم طوارئ.',
      ] },
      { id: 'accounts', title: 'حسابك', body: [
        { list: [
          'عليك تقديم معلومات صحيحة وتحديثها، بما في ذلك بريدك الإلكتروني الذي تؤكّده برمز.',
          'يجب أن يكون عمرك 18 عامًا على الأقل لإنشاء حساب. يمكن للوالد أو الوصي القانوني الحجز لطفل من حسابه الخاص.',
          'احتفظ بكلمة المرور سرّية. أنت مسؤول عمّا يحدث في حسابك؛ أبلغنا فورًا على {email} إذا ظننت أن شخصًا آخر استخدمه.',
          'شخص واحد، حساب واحد. لا يجوز بيع الحسابات أو مشاركتها.',
        ] },
      ] },
      { id: 'doctors', title: 'الأطباء', body: [
        'يجب أن يكون الأطباء مسجّلين في نقابة الأطباء في لبنان. لا يظهر ملف الطبيب للمرضى إلا بعد أن يتحقّق أحد المشرفين من رقم التسجيل الذي قدّمه.',
        'هذا التحقّق احتياط إضافي وليس ضمانة: يبقى الطبيب مسؤولًا عن دقّة ملفه وتعرفته ومواعيد عمله وسلوكه المهني، وعليه تحديث أوقات توفّره.',
      ] },
      { id: 'bookings', title: 'المواعيد', body: [
        { list: [
          'الحجز طلبٌ إلى أن يؤكّده الطبيب، إلا إذا كان الطبيب يقبل الحجوزات تلقائيًا.',
          'ألغِ موعدك أو غيّره في أقرب وقت ممكن ليستفيد منه مريض آخر. يُسجَّل الإلغاء قبل أقل من 24 ساعة من الموعد كإلغاء متأخّر، وقد تفرض بعض العيادات رسمًا عليه.',
          'التعرفة المعروضة للعلم فقط، وتُدفع مباشرة للطبيب أو العيادة وليس عبر ClinicFinder.',
          'يمكن للطبيب رفض الحجز أو إلغاؤه، وتصلك إشعارات بذلك.',
        ] },
      ] },
      { id: 'prescriptions', title: 'الوصفات الرقمية', body: [
        'يمكن للأطباء إصدار وصفات عبر ClinicFinder. تحمل كل وصفة رمز تحقّق يمكن للصيدلية التحقّق منه في صفحة التحقّق. الوصفة من مسؤولية الطبيب وحده؛ ويجب توجيه أي سؤال عن العلاج إليه أو إلى صيدلي.',
      ] },
      { id: 'reviews', title: 'التقييمات والآراء', body: [
        'بعد زيارة مكتملة، يمكن للمريض تقييم الطبيب من 1 إلى 5 نجوم وإضافة تعليق. التقييمات علنية وتُظهر اسمك الأول والحرف الأول من اسم عائلتك.',
        { list: [
          'كن صادقًا ومحترمًا، وصف تجربتك الخاصة.',
          'لا تذكر تفاصيل طبية أو أرقام هواتف أو أي معلومات شخصية عنك أو عن غيرك.',
          'ممنوع الشتم أو التهديد أو التمييز أو الإعلان أو التقييمات المزيّفة.',
        ] },
        'يمكن للمشرفين إخفاء أي تقييم يخالف هذه القواعد. التقييم المخفي لا يُعرض ولا يُحتسب في تقييم الطبيب، ويُبلَّغ كاتبه بالسبب.',
      ] },
      { id: 'conduct', title: 'الاستخدام المقبول', body: [
        'لا تُسِئ استخدام الخدمة: لا حجوزات وهمية، ولا محاولات للوصول إلى بيانات الآخرين، ولا جمع آلي للبيانات، ولا أي شيء يعطّل الموقع أو يخالف القانون اللبناني.',
      ] },
      { id: 'maps', title: 'معلومات العيادات والخرائط', body: [
        'مواقع العيادات والمستشفيات مصدرها OpenStreetMap (© مساهمو OpenStreetMap، رخصة ODbL) والمشرفون. نسعى إلى دقّتها لكن لا نضمن أن كل عنوان أو رقم أو دوام محدّث: تأكّد من العيادة قبل التوجّه إليها.',
      ] },
      { id: 'suspension', title: 'تعليق الحساب وإغلاقه', body: [
        'يمكننا تعليق أو إغلاق أي حساب يخالف هذه الشروط؛ وتُلغى عندها مواعيده المقبلة ويُبلَّغ الطرف الآخر. يمكنك حذف حسابك في أي وقت من الإعدادات.',
      ] },
      { id: 'liability', title: 'المسؤولية', body: [
        'نعمل على أن يكون ClinicFinder متاحًا ودقيقًا، لكن الخدمة تُقدَّم كما هي. وضمن الحدود التي يسمح بها القانون، لا يتحمّل ClinicFinder مسؤولية الرعاية الطبية التي يقدّمها الأطباء، ولا قرارات الطبيب أو العيادة، ولا الخسائر الناتجة عن معلومات قدّمها طبيب أو عيادة أو طرف ثالث.',
      ] },
      { id: 'changes', title: 'تعديل الشروط', body: [
        'قد نحدّث هذه الشروط. يدلّ التاريخ في الأعلى على النسخة السارية؛ وإذا كان التغيير مهمًا نُبلغك عبر البريد الإلكتروني أو في التطبيق قبل سريانه.',
      ] },
      { id: 'law', title: 'القانون المطبّق', body: [
        'تخضع هذه الشروط للقانون اللبناني. وأي نزاع يتعذّر حلّه وديًا يُرفع أمام المحاكم المختصّة في بيروت.',
      ] },
      { id: 'contact', title: 'التواصل', body: ['للأسئلة حول هذه الشروط: {email}.'] },
    ],
  },
};

const privacy = {
  en: {
    title: 'Privacy Policy',
    intro: 'Your health information is sensitive. This policy explains what ClinicFinder collects, why, who can see it and how you stay in control. We process personal data in line with Lebanese Law No. 81 of 10 October 2018 on Electronic Transactions and Personal Data.',
    sections: [
      { id: 'collect', title: 'What we collect', body: [
        { list: [
          'Account: your name, email address, phone number, password (stored only as a secure hash, never in readable form), gender if you give it, and your language and notification choices.',
          'Patients’ health profile: date of birth, city, blood type, allergies, insurer and policy number, and an emergency contact.',
          'Doctors’ profile: specialty, Order of Physicians registration number, practice address and map position, fees, languages, insurers accepted, education and opening hours.',
          'Care records: appointments and their history, and the prescriptions doctors issue.',
          'Reviews you write, and in-app notifications.',
          'Technical data: server logs (request time, address and errors), kept to secure and fix the service.',
        ] },
      ] },
      { id: 'location', title: 'Your location', body: [
        'If you choose “Use my current location”, your browser shares your position so we can sort doctors and clinics by distance. It stays on your device for the current browser tab and is sent only with that search: we never store it in our database. You can always choose a city instead.',
      ] },
      { id: 'use', title: 'Why we use it', body: [
        { list: [
          'To run your account and confirm your email address.',
          'To let you find doctors, book, reschedule or cancel appointments.',
          'To let your doctor prepare your visit and issue prescriptions.',
          'To verify doctors’ licenses before they become visible to patients.',
          'To send you the emails and notifications the service needs (codes, booking updates, prescriptions), and others only if you allow them in Settings.',
          'To keep the service secure, prevent abuse and meet our legal obligations.',
        ] },
        'We do not sell your data, and we do not use your health information for advertising.',
      ] },
      { id: 'who', title: 'Who can see your information', body: [
        { list: [
          'Your doctor: when you book with a doctor, they see your name, contact details and health profile for that care, as well as your visits with them and the prescriptions they wrote.',
          'Patients and visitors: a doctor’s public profile; for reviews, only the stars, the comment and the author’s first name with the initial of their last name.',
          'Pharmacies: when you share a prescription’s verification code, they can check that prescription, the doctor who wrote it and your initials – nothing else.',
          'ClinicFinder administrators: what they need to verify doctors, support users and moderate reviews.',
          'Service providers acting for us, under confidentiality: hosting and our email provider, only to deliver the service.',
          'Authorities, when Lebanese law requires it.',
        ] },
      ] },
      { id: 'storage', title: 'How long we keep it', body: [
        'We keep your data while your account is open. If you delete your account (Settings → Account), your profile, appointments, prescriptions, reviews and notifications are permanently erased; reviews you wrote are removed from doctors’ ratings. Server logs are kept for a limited time for security.',
      ] },
      { id: 'security', title: 'Security', body: [
        'Connections are encrypted, passwords are hashed, sign-in is protected against repeated attempts, and one-time codes expire quickly. Each role only reaches what it needs. No system is perfectly secure, so please use a strong password and keep it to yourself.',
      ] },
      { id: 'rights', title: 'Your rights', body: [
        'You can see and correct your information in Settings at any time, change which notifications you receive, and delete your account. You can also ask us, at {email}, for a copy of your data, a correction, or to stop a use you object to. We answer within 30 days.',
      ] },
      { id: 'storage-browser', title: 'Cookies and browser storage', body: [
        'We do not use advertising, analytics or tracking cookies. When you sign in, we set one secure sign-in cookie. Only our server can read it: the website’s own code cannot, and it is never sent from other websites. Without “Keep me signed in on this device” it is removed when you close your browser; with it, it lasts up to 30 days. Signing out, or one day without using your account, ends it. Your browser also remembers your language and, during a search, your chosen location, so the site works. This cookie is needed to keep you signed in, so it does not ask for consent.',
      ] },
      { id: 'children', title: 'Children', body: [
        'Accounts are for adults. A parent or guardian manages bookings for a child and is responsible for the information they share about them.',
      ] },
      { id: 'changes', title: 'Changes to this policy', body: [
        'We may update this policy. The date at the top shows the latest version; important changes are announced by email or in the app before they apply.',
      ] },
      { id: 'contact', title: 'Contact', body: ['Questions or requests about your data: {email}.'] },
    ],
  },
  fr: {
    title: 'Politique de confidentialité',
    intro: 'Vos informations de santé sont sensibles. Cette politique explique ce que ClinicFinder collecte, pourquoi, qui peut le voir et comment vous gardez la maîtrise. Nous traitons les données personnelles conformément à la loi libanaise n° 81 du 10 octobre 2018 relative aux transactions électroniques et aux données à caractère personnel.',
    sections: [
      { id: 'collect', title: 'Ce que nous collectons', body: [
        { list: [
          'Compte : nom, adresse e-mail, téléphone, mot de passe (conservé uniquement sous forme chiffrée, jamais lisible), genre si vous l’indiquez, langue et préférences de notification.',
          'Profil de santé des patients : date de naissance, ville, groupe sanguin, allergies, assureur et numéro de contrat, contact d’urgence.',
          'Profil des médecins : spécialité, numéro d’inscription à l’Ordre, adresse et position du cabinet, tarifs, langues, assureurs acceptés, formation et horaires.',
          'Dossiers de soins : rendez-vous et leur historique, ordonnances émises par les médecins.',
          'Les avis que vous écrivez et les notifications de l’application.',
          'Données techniques : journaux du serveur (heure, adresse et erreurs des requêtes), conservés pour sécuriser et corriger le service.',
        ] },
      ] },
      { id: 'location', title: 'Votre position', body: [
        'Si vous choisissez « Utiliser ma position actuelle », votre navigateur partage votre position afin de trier médecins et cliniques par distance. Elle reste sur votre appareil pour l’onglet en cours et n’est envoyée qu’avec cette recherche : nous ne l’enregistrons jamais dans notre base de données. Vous pouvez toujours choisir une ville à la place.',
      ] },
      { id: 'use', title: 'Pourquoi nous les utilisons', body: [
        { list: [
          'Pour gérer votre compte et confirmer votre adresse e-mail.',
          'Pour vous permettre de trouver des médecins, de prendre, déplacer ou annuler des rendez-vous.',
          'Pour permettre à votre médecin de préparer la consultation et d’émettre des ordonnances.',
          'Pour vérifier la licence des médecins avant qu’ils soient visibles.',
          'Pour vous envoyer les e-mails et notifications nécessaires au service (codes, suivi des rendez-vous, ordonnances), et les autres seulement si vous les autorisez dans les Paramètres.',
          'Pour sécuriser le service, prévenir les abus et respecter nos obligations légales.',
        ] },
        'Nous ne vendons pas vos données et n’utilisons pas vos informations de santé à des fins publicitaires.',
      ] },
      { id: 'who', title: 'Qui peut voir vos informations', body: [
        { list: [
          'Votre médecin : lorsque vous prenez rendez-vous, il voit votre nom, vos coordonnées et votre profil de santé pour ces soins, ainsi que vos consultations avec lui et les ordonnances qu’il a rédigées.',
          'Patients et visiteurs : le profil public d’un médecin ; pour les avis, seulement les étoiles, le commentaire et le prénom de l’auteur avec l’initiale de son nom.',
          'Pharmacies : lorsque vous communiquez le code de vérification d’une ordonnance, elles peuvent vérifier cette ordonnance, le médecin qui l’a rédigée et vos initiales – rien d’autre.',
          'Administrateurs de ClinicFinder : ce dont ils ont besoin pour vérifier les médecins, aider les utilisateurs et modérer les avis.',
          'Prestataires agissant pour nous, tenus à la confidentialité : hébergement et service d’e-mail, uniquement pour fournir le service.',
          'Les autorités, lorsque la loi libanaise l’exige.',
        ] },
      ] },
      { id: 'storage', title: 'Durée de conservation', body: [
        'Nous conservons vos données tant que votre compte est ouvert. Si vous supprimez votre compte (Paramètres → Compte), votre profil, vos rendez-vous, ordonnances, avis et notifications sont définitivement effacés ; vos avis sont retirés des notes des médecins. Les journaux du serveur sont gardés une durée limitée pour la sécurité.',
      ] },
      { id: 'security', title: 'Sécurité', body: [
        'Les connexions sont chiffrées, les mots de passe hachés, la connexion est protégée contre les tentatives répétées et les codes à usage unique expirent rapidement. Chaque rôle n’accède qu’à ce dont il a besoin. Aucun système n’est parfaitement sûr : choisissez un mot de passe robuste et gardez-le pour vous.',
      ] },
      { id: 'rights', title: 'Vos droits', body: [
        'Vous pouvez consulter et corriger vos informations dans les Paramètres à tout moment, choisir vos notifications et supprimer votre compte. Vous pouvez aussi nous demander, à {email}, une copie de vos données, une rectification ou l’arrêt d’un usage auquel vous vous opposez. Nous répondons sous 30 jours.',
      ] },
      { id: 'storage-browser', title: 'Cookies et stockage du navigateur', body: [
        'Nous n’utilisons pas de cookies publicitaires, de mesure d’audience ni de suivi. Lorsque vous vous connectez, nous déposons un seul cookie de connexion sécurisé. Seul notre serveur peut le lire : le code du site lui-même ne le peut pas, et il n’est jamais envoyé depuis d’autres sites. Sans « Rester connecté sur cet appareil », il est supprimé à la fermeture du navigateur ; avec cette option, il dure jusqu’à 30 jours. La déconnexion, ou une journée sans utiliser votre compte, y met fin. Votre navigateur retient aussi votre langue et, pendant une recherche, la position choisie, pour que le site fonctionne. Ce cookie est nécessaire pour rester connecté : il ne demande donc pas de consentement.',
      ] },
      { id: 'children', title: 'Enfants', body: [
        'Les comptes sont réservés aux adultes. Un parent ou tuteur gère les rendez-vous d’un enfant et est responsable des informations qu’il partage à son sujet.',
      ] },
      { id: 'changes', title: 'Modifications', body: [
        'Nous pouvons mettre à jour cette politique. La date en haut indique la version en vigueur ; les changements importants sont annoncés par e-mail ou dans l’application avant leur entrée en vigueur.',
      ] },
      { id: 'contact', title: 'Contact', body: ['Questions ou demandes concernant vos données : {email}.'] },
    ],
  },
  ar: {
    title: 'سياسة الخصوصية',
    intro: 'معلوماتك الصحية حسّاسة. توضّح هذه السياسة ما يجمعه ClinicFinder ولماذا، ومن يمكنه الاطلاع عليه، وكيف تبقى متحكّمًا به. نعالج البيانات الشخصية وفقًا للقانون اللبناني رقم 81 تاريخ 10 تشرين الأول 2018 المتعلّق بالمعاملات الإلكترونية والبيانات ذات الطابع الشخصي.',
    sections: [
      { id: 'collect', title: 'ما الذي نجمعه', body: [
        { list: [
          'الحساب: الاسم، البريد الإلكتروني، رقم الهاتف، كلمة المرور (تُحفظ مشفّرة فقط ولا تُقرأ أبدًا)، الجنس إن ذكرته، واللغة وخيارات الإشعارات.',
          'الملف الصحي للمرضى: تاريخ الميلاد، المدينة، فئة الدم، الحساسية، شركة التأمين ورقم البوليصة، وجهة اتصال للطوارئ.',
          'ملف الأطباء: الاختصاص، رقم التسجيل في نقابة الأطباء، عنوان العيادة وموقعها على الخريطة، التعرفة، اللغات، شركات التأمين المقبولة، الشهادات ومواعيد العمل.',
          'السجلات العلاجية: المواعيد وتاريخها، والوصفات التي يصدرها الأطباء.',
          'التقييمات التي تكتبها والإشعارات داخل التطبيق.',
          'بيانات تقنية: سجلات الخادم (وقت الطلب وعنوانه والأخطاء)، تُحفظ لحماية الخدمة وإصلاحها.',
        ] },
      ] },
      { id: 'location', title: 'موقعك', body: [
        'إذا اخترت «استخدم موقعي الحالي»، يشارك متصفّحك موقعك لنرتّب الأطباء والعيادات حسب المسافة. يبقى الموقع على جهازك طوال التبويب الحالي ولا يُرسل إلا مع ذلك البحث: لا نحفظه أبدًا في قاعدة بياناتنا. ويمكنك دائمًا اختيار مدينة بدلًا منه.',
      ] },
      { id: 'use', title: 'لماذا نستخدمها', body: [
        { list: [
          'لإدارة حسابك وتأكيد بريدك الإلكتروني.',
          'لتتمكّن من إيجاد الأطباء وحجز المواعيد أو تغييرها أو إلغائها.',
          'ليتمكّن طبيبك من التحضير للزيارة وإصدار الوصفات.',
          'للتحقّق من تراخيص الأطباء قبل ظهورهم للمرضى.',
          'لإرسال الرسائل والإشعارات التي تحتاجها الخدمة (الرموز، تحديثات المواعيد، الوصفات)، وغيرها فقط إذا سمحت بها في الإعدادات.',
          'لحماية الخدمة ومنع إساءة الاستخدام والوفاء بالتزاماتنا القانونية.',
        ] },
        'لا نبيع بياناتك، ولا نستخدم معلوماتك الصحية لأغراض إعلانية.',
      ] },
      { id: 'who', title: 'من يمكنه الاطلاع على معلوماتك', body: [
        { list: [
          'طبيبك: عند الحجز لديه، يرى اسمك ووسائل الاتصال بك وملفك الصحي لهذه الرعاية، وزياراتك لديه والوصفات التي كتبها.',
          'المرضى والزوار: الملف العام للطبيب؛ وفي التقييمات، النجوم والتعليق والاسم الأول للكاتب مع الحرف الأول من اسم عائلته فقط.',
          'الصيدليات: عندما تشارك رمز التحقّق من وصفة، يمكنها التحقّق من تلك الوصفة والطبيب الذي كتبها والأحرف الأولى من اسمك – لا أكثر.',
          'مشرفو ClinicFinder: ما يحتاجونه للتحقّق من الأطباء ومساعدة المستخدمين ومراجعة التقييمات.',
          'مزوّدو خدمات يعملون لحسابنا وملتزمون بالسرّية: الاستضافة ومزوّد البريد الإلكتروني، فقط لتقديم الخدمة.',
          'السلطات، عندما يفرض القانون اللبناني ذلك.',
        ] },
      ] },
      { id: 'storage', title: 'مدة الاحتفاظ', body: [
        'نحتفظ ببياناتك ما دام حسابك مفتوحًا. إذا حذفت حسابك (الإعدادات ← الحساب)، يُمحى نهائيًا ملفك ومواعيدك ووصفاتك وتقييماتك وإشعاراتك، وتُزال تقييماتك من علامات الأطباء. وتُحفظ سجلات الخادم مدة محدودة لأغراض الأمان.',
      ] },
      { id: 'security', title: 'الأمان', body: [
        'الاتصالات مشفّرة، وكلمات المرور مُجزّأة، وتسجيل الدخول محميّ من المحاولات المتكرّرة، والرموز المؤقّتة تنتهي صلاحيتها بسرعة. ولا يصل كل دور إلا إلى ما يحتاجه. لا يوجد نظام آمن تمامًا، لذا استخدم كلمة مرور قوية واحتفظ بها لنفسك.',
      ] },
      { id: 'rights', title: 'حقوقك', body: [
        'يمكنك الاطلاع على معلوماتك وتصحيحها في الإعدادات في أي وقت، واختيار الإشعارات، وحذف حسابك. ويمكنك أيضًا أن تطلب منّا على {email} نسخة من بياناتك أو تصحيحها أو وقف استخدام تعترض عليه. نجيب خلال 30 يومًا.',
      ] },
      { id: 'storage-browser', title: 'ملفات تعريف الارتباط وتخزين المتصفّح', body: [
        'لا نستخدم ملفات تعريف ارتباط إعلانية أو لقياس الزيارات أو للتتبّع. عند تسجيل الدخول نضع ملف تعريف ارتباط آمنًا واحدًا لتسجيل الدخول، لا يقرؤه إلا خادمنا: لا يستطيع كود الموقع نفسه قراءته، ولا يُرسَل أبدًا من مواقع أخرى. من دون «ابقَ مسجّلًا على هذا الجهاز» يُحذف عند إغلاق المتصفّح، ومعه يبقى حتى 30 يومًا. وينتهي عند تسجيل الخروج أو بعد يوم من عدم استخدام حسابك. ويحفظ متصفّحك أيضًا لغتك، وأثناء البحث الموقع الذي اخترته، ليعمل الموقع. هذا الملف ضروري لإبقائك متصلًا، لذلك لا يطلب موافقتك.',
      ] },
      { id: 'children', title: 'الأطفال', body: [
        'الحسابات مخصّصة للبالغين. يدير الوالد أو الوصي مواعيد الطفل ويكون مسؤولًا عن المعلومات التي يشاركها عنه.',
      ] },
      { id: 'changes', title: 'تعديل السياسة', body: [
        'قد نحدّث هذه السياسة. يدلّ التاريخ في الأعلى على النسخة السارية؛ ونُعلن التغييرات المهمّة عبر البريد الإلكتروني أو في التطبيق قبل سريانها.',
      ] },
      { id: 'contact', title: 'التواصل', body: ['للأسئلة أو الطلبات المتعلّقة ببياناتك: {email}.'] },
    ],
  },
};

export const LEGAL = { terms, privacy };
