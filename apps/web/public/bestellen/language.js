/* Delivery interface language; restaurant/POS content is deliberately excluded. */
(() => {
  'use strict';
  const select = document.getElementById('languageSelect');
  if (!select) return;
  const codes = ['de','en','tr','ar','pl','ru','uk','fr','es','it','fa','vi'];
  const sources = ['Lieferung','Abholung','Restaurants finden','Heute gibt’s','was Gutes.','Lass dir dein Essen liefern oder hol’s selbst ab.','Adresse oder Postleitzahl','Straße, Hausnummer, Ort oder PLZ','Meinen Standort verwenden','Essen','Lebensmittel','Kiosk & Presse','Blumen','Mode','Alle Restaurants','Kürzeste Wartezeit','Meine Favoriten','Suche und Filter','Kostenlose Lieferung','Lieferung unter 1 €','Bis 30 Minuten','Filter zurücksetzen','Restaurant suchen','Restaurantname','Sortieren','Empfohlen','Warenkorb','Bestellstatus','Entdecke Bringness','Alle Restaurants entdecken →','Sprache auswählen'];
  const rows = {
    en:['Delivery','Collection','Find restaurants','Today calls for','something good.','Get your food delivered or collect it yourself.','Address or postcode','Street, house number, city or postcode','Use my location','Food','Groceries','News & convenience','Flowers','Fashion','All restaurants','Shortest wait','My favourites','Search and filters','Free delivery','Delivery under €1','Up to 30 minutes','Reset filters','Find a restaurant','Restaurant name','Sort by','Recommended','Basket','Order status','Discover Bringness','Explore all restaurants →','Choose language'],
    tr:['Teslimat','Gel al','Restoran bul','Bugün','güzel bir şeyler.','Yemeğin kapına gelsin ya da kendin al.','Adres veya posta kodu','Sokak, kapı numarası, şehir veya posta kodu','Konumumu kullan','Yemek','Market','Büfe ve gazete','Çiçek','Moda','Tüm restoranlar','En kısa bekleme','Favorilerim','Arama ve filtreler','Ücretsiz teslimat','1 € altında teslimat','30 dakikaya kadar','Filtreleri sıfırla','Restoran ara','Restoran adı','Sırala','Önerilen','Sepet','Sipariş durumu','Bringness’i keşfet','Tüm restoranları keşfet →','Dil seç'],
    ar:['توصيل','استلام','ابحث عن مطاعم','اليوم نختار','شيئًا لذيذًا.','اطلب طعامك للتوصيل أو استلمه بنفسك.','العنوان أو الرمز البريدي','الشارع ورقم المنزل والمدينة أو الرمز البريدي','استخدم موقعي','طعام','بقالة','كشك وصحف','زهور','أزياء','جميع المطاعم','أقصر وقت انتظار','المفضلة','البحث والتصفية','توصيل مجاني','توصيل بأقل من 1 €','حتى 30 دقيقة','إعادة ضبط الفلاتر','ابحث عن مطعم','اسم المطعم','ترتيب حسب','موصى به','السلة','حالة الطلب','اكتشف Bringness','اكتشف جميع المطاعم ←','اختر اللغة'],
    pl:['Dostawa','Odbiór','Znajdź restauracje','Dziś pora na','coś dobrego.','Zamów jedzenie z dostawą lub odbierz samodzielnie.','Adres lub kod pocztowy','Ulica, numer domu, miasto lub kod pocztowy','Użyj mojej lokalizacji','Jedzenie','Artykuły spożywcze','Kiosk i prasa','Kwiaty','Moda','Wszystkie restauracje','Najkrótsze oczekiwanie','Ulubione','Szukaj i filtruj','Bezpłatna dostawa','Dostawa poniżej 1 €','Do 30 minut','Resetuj filtry','Szukaj restauracji','Nazwa restauracji','Sortuj','Polecane','Koszyk','Status zamówienia','Odkryj Bringness','Odkryj wszystkie restauracje →','Wybierz język'],
    ru:['Доставка','Самовывоз','Найти рестораны','Сегодня хочется','чего-нибудь вкусного.','Закажите еду с доставкой или заберите сами.','Адрес или почтовый индекс','Улица, номер дома, город или индекс','Использовать моё местоположение','Еда','Продукты','Киоск и пресса','Цветы','Мода','Все рестораны','Самое короткое ожидание','Избранное','Поиск и фильтры','Бесплатная доставка','Доставка дешевле 1 €','До 30 минут','Сбросить фильтры','Поиск ресторана','Название ресторана','Сортировка','Рекомендуемые','Корзина','Статус заказа','Откройте Bringness','Посмотреть все рестораны →','Выбрать язык'],
    uk:['Доставка','Самовивіз','Знайти ресторани','Сьогодні хочеться','чогось смачного.','Замовте їжу з доставкою або заберіть самі.','Адреса або поштовий індекс','Вулиця, номер будинку, місто або індекс','Використати моє місцезнаходження','Їжа','Продукти','Кіоск і преса','Квіти','Мода','Усі ресторани','Найкоротше очікування','Обране','Пошук і фільтри','Безкоштовна доставка','Доставка дешевше 1 €','До 30 хвилин','Скинути фільтри','Пошук ресторану','Назва ресторану','Сортування','Рекомендовані','Кошик','Статус замовлення','Відкрийте Bringness','Переглянути всі ресторани →','Вибрати мову'],
    fr:['Livraison','À emporter','Trouver des restaurants',"Aujourd’hui, envie de",'quelque chose de bon.','Faites-vous livrer ou récupérez votre repas.','Adresse ou code postal','Rue, numéro, ville ou code postal','Utiliser ma position','Repas','Courses','Kiosque et presse','Fleurs','Mode','Tous les restaurants','Attente la plus courte','Mes favoris','Recherche et filtres','Livraison gratuite','Livraison à moins de 1 €',"Jusqu’à 30 minutes",'Réinitialiser les filtres','Chercher un restaurant','Nom du restaurant','Trier','Recommandés','Panier','Suivi de commande','Découvrez Bringness','Découvrir tous les restaurants →','Choisir la langue'],
    es:['Entrega','Recogida','Buscar restaurantes','Hoy apetece','algo bueno.','Pide comida a domicilio o recógela tú mismo.','Dirección o código postal','Calle, número, ciudad o código postal','Usar mi ubicación','Comida','Supermercado','Quiosco y prensa','Flores','Moda','Todos los restaurantes','Menor espera','Mis favoritos','Búsqueda y filtros','Entrega gratuita','Entrega por menos de 1 €','Hasta 30 minutos','Restablecer filtros','Buscar restaurante','Nombre del restaurante','Ordenar','Recomendados','Cesta','Estado del pedido','Descubre Bringness','Descubrir todos los restaurantes →','Elegir idioma'],
    it:['Consegna','Ritiro','Trova ristoranti','Oggi ci vuole','qualcosa di buono.','Ordina a domicilio o ritira di persona.','Indirizzo o CAP','Via, numero civico, città o CAP','Usa la mia posizione','Cibo','Spesa','Edicola e giornali','Fiori','Moda','Tutti i ristoranti','Attesa più breve','I miei preferiti','Ricerca e filtri','Consegna gratuita','Consegna sotto 1 €','Fino a 30 minuti','Reimposta filtri','Cerca ristorante','Nome del ristorante','Ordina','Consigliati','Carrello',"Stato dell’ordine",'Scopri Bringness','Scopri tutti i ristoranti →','Scegli lingua'],
    fa:['ارسال','تحویل حضوری','یافتن رستوران','امروز وقت','یک غذای خوشمزه است.','غذا را درب منزل تحویل بگیرید یا حضوری دریافت کنید.','آدرس یا کد پستی','خیابان، پلاک، شهر یا کد پستی','استفاده از موقعیت من','غذا','خواربار','کیوسک و روزنامه','گل','پوشاک','همه رستوران‌ها','کوتاه‌ترین زمان انتظار','علاقه‌مندی‌های من','جستجو و فیلترها','ارسال رایگان','ارسال زیر ۱ یورو','تا ۳۰ دقیقه','بازنشانی فیلترها','جستجوی رستوران','نام رستوران','مرتب‌سازی','پیشنهادها','سبد خرید','وضعیت سفارش','Bringness را کشف کنید','مشاهده همه رستوران‌ها ←','انتخاب زبان'],
    vi:['Giao hàng','Tự đến lấy','Tìm nhà hàng','Hôm nay hãy thưởng thức','món ngon.','Đặt giao đồ ăn hoặc tự đến lấy.','Địa chỉ hoặc mã bưu chính','Đường, số nhà, thành phố hoặc mã bưu chính','Dùng vị trí của tôi','Đồ ăn','Thực phẩm','Ki-ốt và báo chí','Hoa','Thời trang','Tất cả nhà hàng','Chờ ngắn nhất','Yêu thích','Tìm kiếm và bộ lọc','Giao hàng miễn phí','Phí giao dưới 1 €','Trong 30 phút','Đặt lại bộ lọc','Tìm nhà hàng','Tên nhà hàng','Sắp xếp','Đề xuất','Giỏ hàng','Trạng thái đơn hàng','Khám phá Bringness','Khám phá tất cả nhà hàng →','Chọn ngôn ngữ']
  };
  const additions = {
    'Restaurants':['Restaurants','Restoranlar','المطاعم','Restauracje','Рестораны','Ресторани','Restaurants','Restaurantes','Ristoranti','رستوران‌ها','Nhà hàng'],
    'Bestellart':['Order type','Sipariş türü','نوع الطلب','Sposób odbioru','Тип заказа','Тип замовлення','Type de commande','Tipo de pedido','Tipo di ordine','نوع سفارش','Hình thức nhận'],
    'Kassenfunktionen':['POS features','Kasa özellikleri','مميزات الكاشير','Funkcje kasy','Функции кассы','Функції каси','Fonctions de caisse','Funciones de caja','Funzioni cassa','امکانات صندوق','Tính năng POS'],
    'Zur Kasse':['Open POS','Kasayı aç','فتح الكاشير','Otwórz kasę','Открыть кассу','Відкрити касу','Ouvrir la caisse','Abrir caja','Apri cassa','باز کردن صندوق','Mở POS'],
    'Für diese Kategorie sind derzeit keine Angebote verfügbar.':['No offers are currently available in this category.','Bu kategoride henüz teklif bulunmuyor.','لا توجد عروض في هذه الفئة حاليًا.','Brak ofert w tej kategorii.','В этой категории пока нет предложений.','У цій категорії поки немає пропозицій.','Aucune offre dans cette catégorie pour le moment.','No hay ofertas en esta categoría por ahora.','Nessuna offerta disponibile in questa categoria.','در حال حاضر پیشنهادی در این دسته وجود ندارد.','Hiện chưa có sản phẩm trong danh mục này.']
  };
  Object.assign(additions, {
    'Geschlossen':['Closed','Kapalı','مغلق','Zamknięte','Закрыто','Зачинено','Fermé','Cerrado','Chiuso','بسته','Đã đóng cửa'],
    'Bestellort ändern':['Change location','Sipariş konumunu değiştir','تغيير موقع الطلب','Zmień lokalizację','Изменить адрес','Змінити адресу','Changer le lieu','Cambiar ubicación','Cambia posizione','تغییر محل سفارش','Đổi địa điểm'],
    'Für diese Postleitzahl und Bestellart wurden keine Restaurants gefunden.':['No restaurants found for this postcode and order type.','Bu posta kodu ve sipariş türü için restoran bulunamadı.','لم يتم العثور على مطاعم لهذا الرمز البريدي ونوع الطلب.','Brak restauracji dla tego kodu i sposobu odbioru.','Для этого индекса и типа заказа рестораны не найдены.','Для цього індексу й типу замовлення ресторанів не знайдено.','Aucun restaurant pour ce code postal et ce type de commande.','No se encontraron restaurantes para este código postal y tipo de pedido.','Nessun ristorante per questo CAP e tipo di ordine.','برای این کد پستی و نوع سفارش رستورانی پیدا نشد.','Không tìm thấy nhà hàng cho mã bưu chính và hình thức nhận này.'],
    'Keine Restaurants für diesen Filter.':['No results match this filter.','Bu filtreye uygun sonuç yok.','لا توجد نتائج تطابق هذا الفلتر.','Brak wyników dla tego filtra.','Нет результатов для этого фильтра.','Немає результатів для цього фільтра.','Aucun résultat pour ce filtre.','No hay resultados para este filtro.','Nessun risultato per questo filtro.','نتیجه‌ای برای این فیلتر وجود ندارد.','Không có kết quả phù hợp với bộ lọc.'],
    'Angebote & Vorteile':['Offers & benefits','Teklifler ve avantajlar','العروض والمزايا','Oferty i korzyści','Предложения и преимущества','Пропозиції та переваги','Offres et avantages','Ofertas y ventajas','Offerte e vantaggi','پیشنهادها و مزایا','Ưu đãi và quyền lợi'],
    'Angebote & Rabatte':['Offers & discounts','Teklifler ve indirimler','العروض والخصومات','Oferty i rabaty','Предложения и скидки','Пропозиції та знижки','Offres et réductions','Ofertas y descuentos','Offerte e sconti','پیشنهادها و تخفیف‌ها','Ưu đãi và giảm giá'],
    'Stempelkarten':['Stamp cards','Damga kartları','بطاقات الأختام','Karty pieczątek','Карты со штампами','Картки зі штампами','Cartes à tampons','Tarjetas de sellos','Tessere a timbri','کارت‌های مهر','Thẻ tích dấu'],
    'Noch keine Shopangaben verfügbar.':['Shop details are not available yet.','Mağaza bilgileri henüz mevcut değil.','لا تتوفر معلومات المتاجر بعد.','Brak danych sklepów.','Сведения о магазинах пока отсутствуют.','Дані магазинів поки відсутні.','Les informations des boutiques ne sont pas encore disponibles.','Aún no hay información de las tiendas.','I dati dei negozi non sono ancora disponibili.','اطلاعات فروشگاه‌ها هنوز در دسترس نیست.','Chưa có thông tin cửa hàng.'],
    'Ernährung':['Dietary preferences','Beslenme tercihleri','التفضيلات الغذائية','Preferencje żywieniowe','Тип питания','Тип харчування','Préférences alimentaires','Preferencias alimentarias','Preferenze alimentari','ترجیحات غذایی','Chế độ ăn'],
    'Vegetarisch':['Vegetarian','Vejetaryen','نباتي','Wegetariańskie','Вегетарианское','Вегетаріанське','Végétarien','Vegetariano','Vegetariano','گیاه‌خواری','Ăn chay'],
    'Vegan':['Vegan','Vegan','نباتي صرف','Wegańskie','Веганское','Веганське','Végane','Vegano','Vegano','وگان','Thuần chay'],
    'Glutenfreie Optionen':['Gluten-free options','Glütensiz seçenekler','خيارات خالية من الغلوتين','Opcje bezglutenowe','Безглютеновые варианты','Безглютенові варіанти','Options sans gluten','Opciones sin gluten','Opzioni senza glutine','گزینه‌های بدون گلوتن','Lựa chọn không gluten'],
    'Halal':['Halal','Helal','حلال','Halal','Халяль','Халяль','Halal','Halal','Halal','حلال','Halal'],
    'Filter verfügbar, sobald Shops passende Angaben hinterlegt haben.':['Filters become available when shops provide the relevant information.','Mağazalar ilgili bilgileri eklediğinde filtreler kullanılabilir.','تتوفر الفلاتر عندما تضيف المتاجر المعلومات اللازمة.','Filtry będą dostępne po uzupełnieniu danych przez sklepy.','Фильтры появятся, когда магазины добавят нужные данные.','Фільтри з’являться, коли магазини додадуть потрібні дані.','Les filtres seront disponibles lorsque les boutiques auront fourni ces informations.','Los filtros estarán disponibles cuando las tiendas faciliten esos datos.','I filtri saranno disponibili quando i negozi forniranno le informazioni.','پس از ثبت اطلاعات مربوطه توسط فروشگاه‌ها، فیلترها فعال می‌شوند.','Bộ lọc sẽ dùng được khi cửa hàng cung cấp thông tin phù hợp.'],
    'Prämien':['Rewards','Ödüller','المكافآت','Nagrody','Награды','Винагороди','Récompenses','Recompensas','Premi','پاداش‌ها','Phần thưởng'],
    'Geschenkkarten':['Gift cards','Hediye kartları','بطاقات الهدايا','Karty podarunkowe','Подарочные карты','Подарункові картки','Cartes cadeaux','Tarjetas regalo','Carte regalo','کارت هدیه','Thẻ quà tặng'],
    'Hilfe':['Help','Yardım','المساعدة','Pomoc','Помощь','Допомога','Aide','Ayuda','Aiuto','راهنما','Trợ giúp'],
    'Mindestbestellwert':['Minimum order','Minimum sipariş','الحد الأدنى للطلب','Minimalne zamówienie','Минимальный заказ','Мінімальне замовлення','Commande minimale','Pedido mínimo','Ordine minimo','حداقل سفارش','Đơn tối thiểu'],

    'Alle Shops':['All shops','Tüm mağazalar','كل المتاجر','Wszystkie sklepy','Все магазины','Усі магазини','Toutes les boutiques','Todas las tiendas','Tutti i negozi','همه فروشگاه‌ها','Tất cả cửa hàng'],
    'Shop suchen':['Find a shop','Mağaza ara','ابحث عن متجر','Szukaj sklepu','Найти магазин','Знайти магазин','Rechercher une boutique','Buscar tienda','Cerca negozio','جستجوی فروشگاه','Tìm cửa hàng'],
    'Shopname':['Shop name','Mağaza adı','اسم المتجر','Nazwa sklepu','Название магазина','Назва магазину','Nom de la boutique','Nombre de tienda','Nome negozio','نام فروشگاه','Tên cửa hàng']
  });
  Object.assign(additions, {
  "Davon MwSt. auf Artikel": [
    "VAT on items included",
    "Ürünlere dahil KDV",
    "منها ضريبة المنتجات",
    "W tym VAT od produktów",
    "В том числе НДС на товары",
    "У тому числі ПДВ на товари",
    "Dont TVA sur articles",
    "IVA de artículos incluido",
    "Di cui IVA sugli articoli",
    "شامل مالیات کالاها",
    "Trong đó VAT sản phẩm"
  ],
  "Liefer-PLZ": [
    "Delivery postcode",
    "Teslimat posta kodu",
    "الرمز البريدي للتوصيل",
    "Kod pocztowy dostawy",
    "Индекс доставки",
    "Індекс доставки",
    "Code postal de livraison",
    "Código postal de entrega",
    "CAP di consegna",
    "کد پستی تحویل",
    "Mã bưu chính giao hàng"
  ],
  "Abhol-PLZ": [
    "Collection postcode",
    "Teslim alma posta kodu",
    "الرمز البريدي للاستلام",
    "Kod pocztowy odbioru",
    "Индекс самовывоза",
    "Індекс самовивозу",
    "Code postal de retrait",
    "Código postal de recogida",
    "CAP di ritiro",
    "کد پستی دریافت",
    "Mã bưu chính nhận hàng"
  ],
  "inkl. MwSt.": [
    "incl. VAT",
    "KDV dahil",
    "شامل الضريبة",
    "z VAT",
    "с НДС",
    "з ПДВ",
    "TVA incluse",
    "IVA incluido",
    "IVA inclusa",
    "با مالیات",
    "gồm VAT"
  ],
  "Deine Testbestellung ist bestätigt!": [
    "Your test order is confirmed!",
    "Test siparişin onaylandı!",
    "تم تأكيد طلبك التجريبي!",
    "Twoje zamówienie testowe zostało potwierdzone!",
    "Ваш тестовый заказ подтверждён!",
    "Ваше тестове замовлення підтверджено!",
    "Votre commande test est confirmée !",
    "¡Tu pedido de prueba está confirmado!",
    "Il tuo ordine di prova è confermato!",
    "سفارش آزمایشی شما تأیید شد!",
    "Đơn thử nghiệm của bạn đã được xác nhận!"
  ],
  "Testbestellung eingegangen": [
    "Test order received",
    "Test siparişi alındı",
    "تم استلام الطلب التجريبي",
    "Otrzymano zamówienie testowe",
    "Тестовый заказ получен",
    "Тестове замовлення отримано",
    "Commande test reçue",
    "Pedido de prueba recibido",
    "Ordine di prova ricevuto",
    "سفارش آزمایشی دریافت شد",
    "Đã nhận đơn thử nghiệm"
  ],
  "Artikelübersicht nicht verfügbar.": [
    "Item overview unavailable.",
    "Ürün özeti mevcut değil.",
    "ملخص المنتجات غير متاح.",
    "Podsumowanie produktów niedostępne.",
    "Список товаров недоступен.",
    "Список товарів недоступний.",
    "Récapitulatif des articles indisponible.",
    "Resumen de artículos no disponible.",
    "Riepilogo articoli non disponibile.",
    "خلاصه کالاها در دسترس نیست.",
    "Không có tổng quan sản phẩm."
  ],
  "Testbestellwert": [
    "Test order total",
    "Test siparişi toplamı",
    "إجمالي الطلب التجريبي",
    "Wartość zamówienia testowego",
    "Сумма тестового заказа",
    "Сума тестового замовлення",
    "Total de la commande test",
    "Total del pedido de prueba",
    "Totale ordine di prova",
    "مبلغ سفارش آزمایشی",
    "Tổng đơn thử nghiệm"
  ],
  "Testbetrieb": [
    "Test mode",
    "Test modu",
    "وضع تجريبي",
    "Tryb testowy",
    "Тестовый режим",
    "Тестовий режим",
    "Mode test",
    "Modo de prueba",
    "Modalità test",
    "حالت آزمایشی",
    "Chế độ thử nghiệm"
  ],
  "Zahlung derzeit nicht abrufbar.": [
    "Payment status currently unavailable.",
    "Ödeme durumu şu anda alınamıyor.",
    "حالة الدفع غير متاحة حاليًا.",
    "Status płatności obecnie niedostępny.",
    "Статус оплаты пока недоступен.",
    "Статус оплати наразі недоступний.",
    "Statut du paiement actuellement indisponible.",
    "Estado del pago no disponible actualmente.",
    "Stato del pagamento al momento non disponibile.",
    "وضعیت پرداخت در حال حاضر در دسترس نیست.",
    "Hiện không lấy được trạng thái thanh toán."
  ],
  "Online bezahlt": [
    "Paid online",
    "Çevrimiçi ödendi",
    "مدفوع عبر الإنترنت",
    "Zapłacono online",
    "Оплачено онлайн",
    "Сплачено онлайн",
    "Payé en ligne",
    "Pagado en línea",
    "Pagato online",
    "پرداخت آنلاین شد",
    "Đã thanh toán trực tuyến"
  ],
  "Bestellungen werden geladen …": [
    "Loading orders …",
    "Siparişler yükleniyor …",
    "جارٍ تحميل الطلبات …",
    "Ładowanie zamówień …",
    "Загрузка заказов …",
    "Завантаження замовлень …",
    "Chargement des commandes …",
    "Cargando pedidos …",
    "Caricamento ordini …",
    "در حال بارگذاری سفارش‌ها …",
    "Đang tải đơn hàng …"
  ],
  "Hier gibt es noch keine Bestellungen.": [
    "No orders yet.",
    "Henüz sipariş yok.",
    "لا توجد طلبات حتى الآن.",
    "Nie ma jeszcze zamówień.",
    "Заказов пока нет.",
    "Замовлень поки немає.",
    "Aucune commande pour le moment.",
    "Todavía no hay pedidos.",
    "Non ci sono ancora ordini.",
    "هنوز سفارشی وجود ندارد.",
    "Chưa có đơn hàng."
  ],
  "Keine passenden Artikel gefunden.": [
    "No matching items found.",
    "Uygun ürün bulunamadı.",
    "لم يتم العثور على منتجات مطابقة.",
    "Nie znaleziono pasujących produktów.",
    "Подходящие товары не найдены.",
    "Відповідні товари не знайдено.",
    "Aucun article correspondant.",
    "No se encontraron artículos coincidentes.",
    "Nessun articolo corrispondente.",
    "کالای مطابق یافت نشد.",
    "Không tìm thấy sản phẩm phù hợp."
  ]
});
  // Shared interface labels for storefront, checkout, confirmation and account dialogs.
  Object.assign(additions, {
  "Speisekarte": [
    "Menu",
    "Menü",
    "قائمة الطعام",
    "Menu",
    "Меню",
    "Меню",
    "Menu",
    "Menú",
    "Menù",
    "منو",
    "Thực đơn"
  ],
  "Sortiment": [
    "Product range",
    "Ürün çeşitleri",
    "المنتجات",
    "Asortyment",
    "Ассортимент",
    "Асортимент",
    "Assortiment",
    "Catálogo",
    "Assortimento",
    "محصولات",
    "Danh mục sản phẩm"
  ],
  "Shop als Favorit speichern": [
    "Save shop as favourite",
    "Mağazayı favorilere ekle",
    "حفظ المتجر في المفضلة",
    "Dodaj sklep do ulubionych",
    "Добавить магазин в избранное",
    "Додати магазин до обраного",
    "Ajouter la boutique aux favoris",
    "Guardar tienda en favoritos",
    "Salva negozio nei preferiti",
    "ذخیره فروشگاه در علاقه‌مندی‌ها",
    "Lưu cửa hàng vào yêu thích"
  ],
  "Im Shop suchen": [
    "Search this shop",
    "Mağazada ara",
    "ابحث في المتجر",
    "Szukaj w sklepie",
    "Поиск в магазине",
    "Пошук у магазині",
    "Rechercher dans la boutique",
    "Buscar en la tienda",
    "Cerca nel negozio",
    "جستجو در فروشگاه",
    "Tìm trong cửa hàng"
  ],
  "Im Sortiment suchen …": [
    "Search products …",
    "Ürünlerde ara …",
    "ابحث في المنتجات …",
    "Szukaj produktów …",
    "Искать товары …",
    "Шукати товари …",
    "Rechercher des produits …",
    "Buscar productos …",
    "Cerca prodotti …",
    "جستجوی محصولات …",
    "Tìm sản phẩm …"
  ],
  "Gericht oder Artikel suchen": [
    "Search dishes or items",
    "Yemek veya ürün ara",
    "ابحث عن طبق أو منتج",
    "Szukaj dania lub produktu",
    "Поиск блюда или товара",
    "Пошук страви або товару",
    "Rechercher un plat ou un article",
    "Buscar plato o artículo",
    "Cerca piatto o articolo",
    "جستجوی غذا یا کالا",
    "Tìm món ăn hoặc sản phẩm"
  ],
  "Liste": [
    "List",
    "Liste",
    "قائمة",
    "Lista",
    "Список",
    "Список",
    "Liste",
    "Lista",
    "Elenco",
    "فهرست",
    "Danh sách"
  ],
  "Kacheln": [
    "Grid",
    "Izgara",
    "شبكة",
    "Siatka",
    "Плитки",
    "Плитки",
    "Grille",
    "Cuadrícula",
    "Griglia",
    "شبکه",
    "Lưới"
  ],
  "Alle": [
    "All",
    "Tümü",
    "الكل",
    "Wszystkie",
    "Все",
    "Усі",
    "Tous",
    "Todos",
    "Tutti",
    "همه",
    "Tất cả"
  ],
  "In den Warenkorb": [
    "Add to basket",
    "Sepete ekle",
    "أضف إلى السلة",
    "Dodaj do koszyka",
    "В корзину",
    "До кошика",
    "Ajouter au panier",
    "Añadir a la cesta",
    "Aggiungi al carrello",
    "افزودن به سبد",
    "Thêm vào giỏ"
  ],
  "Dein Warenkorb ist noch leer.": [
    "Your basket is empty.",
    "Sepetin henüz boş.",
    "سلتك فارغة.",
    "Twój koszyk jest pusty.",
    "Ваша корзина пуста.",
    "Ваш кошик порожній.",
    "Votre panier est vide.",
    "Tu cesta está vacía.",
    "Il tuo carrello è vuoto.",
    "سبد خرید شما خالی است.",
    "Giỏ hàng của bạn đang trống."
  ],
  "Lege Artikel aus unserem Sortiment in den Warenkorb.": [
    "Add items from our range to your basket.",
    "Ürünlerimizi sepetine ekle.",
    "أضف منتجاتنا إلى سلتك.",
    "Dodaj produkty z naszego asortymentu do koszyka.",
    "Добавьте товары из нашего ассортимента в корзину.",
    "Додайте товари з нашого асортименту до кошика.",
    "Ajoutez nos articles à votre panier.",
    "Añade artículos de nuestro catálogo a tu cesta.",
    "Aggiungi articoli del nostro assortimento al carrello.",
    "محصولات ما را به سبد خرید اضافه کنید.",
    "Thêm sản phẩm của chúng tôi vào giỏ hàng."
  ],
  "Bestellübersicht": [
    "Order overview",
    "Sipariş özeti",
    "ملخص الطلب",
    "Podsumowanie zamówienia",
    "Обзор заказа",
    "Огляд замовлення",
    "Récapitulatif de commande",
    "Resumen del pedido",
    "Riepilogo ordine",
    "خلاصه سفارش",
    "Tổng quan đơn hàng"
  ],
  "Deine Bestellung im Überblick": [
    "Your order at a glance",
    "Siparişine genel bakış",
    "نظرة عامة على طلبك",
    "Twoje zamówienie w skrócie",
    "Ваш заказ",
    "Ваше замовлення",
    "Votre commande en un coup d’œil",
    "Tu pedido de un vistazo",
    "Il tuo ordine in breve",
    "نمای کلی سفارش شما",
    "Tóm tắt đơn hàng của bạn"
  ],
  "Deine Artikel": [
    "Your items",
    "Ürünlerin",
    "منتجاتك",
    "Twoje produkty",
    "Ваши товары",
    "Ваші товари",
    "Vos articles",
    "Tus artículos",
    "I tuoi articoli",
    "محصولات شما",
    "Sản phẩm của bạn"
  ],
  "Warenkorb bearbeiten": [
    "Edit basket",
    "Sepeti düzenle",
    "تعديل السلة",
    "Edytuj koszyk",
    "Изменить корзину",
    "Редагувати кошик",
    "Modifier le panier",
    "Editar cesta",
    "Modifica carrello",
    "ویرایش سبد خرید",
    "Sửa giỏ hàng"
  ],
  "Lieferadresse": [
    "Delivery address",
    "Teslimat adresi",
    "عنوان التوصيل",
    "Adres dostawy",
    "Адрес доставки",
    "Адреса доставки",
    "Adresse de livraison",
    "Dirección de entrega",
    "Indirizzo di consegna",
    "نشانی تحویل",
    "Địa chỉ giao hàng"
  ],
  "Abholadresse": [
    "Collection address",
    "Teslim alma adresi",
    "عنوان الاستلام",
    "Adres odbioru",
    "Адрес самовывоза",
    "Адреса самовивозу",
    "Adresse de retrait",
    "Dirección de recogida",
    "Indirizzo di ritiro",
    "نشانی دریافت",
    "Địa chỉ nhận hàng"
  ],
  "Ändern": [
    "Change",
    "Değiştir",
    "تغيير",
    "Zmień",
    "Изменить",
    "Змінити",
    "Modifier",
    "Cambiar",
    "Modifica",
    "تغییر",
    "Thay đổi"
  ],
  "Zahlungsart": [
    "Payment method",
    "Ödeme yöntemi",
    "طريقة الدفع",
    "Metoda płatności",
    "Способ оплаты",
    "Спосіб оплати",
    "Mode de paiement",
    "Método de pago",
    "Metodo di pagamento",
    "روش پرداخت",
    "Phương thức thanh toán"
  ],
  "Bestätigen": [
    "Confirm",
    "Onayla",
    "تأكيد",
    "Potwierdź",
    "Подтвердить",
    "Підтвердити",
    "Confirmer",
    "Confirmar",
    "Conferma",
    "تأیید",
    "Xác nhận"
  ],
  "Bestätigung": [
    "Confirmation",
    "Onay",
    "تأكيد",
    "Potwierdzenie",
    "Подтверждение",
    "Підтвердження",
    "Confirmation",
    "Confirmación",
    "Conferma",
    "تأیید",
    "Xác nhận"
  ],
  "Zwischensumme": [
    "Subtotal",
    "Ara toplam",
    "المجموع الفرعي",
    "Suma częściowa",
    "Промежуточный итог",
    "Проміжна сума",
    "Sous-total",
    "Subtotal",
    "Subtotale",
    "جمع جزء",
    "Tạm tính"
  ],
  "Pfand": [
    "Deposit",
    "Depozito",
    "وديعة",
    "Kaucja",
    "Залог",
    "Застава",
    "Consigne",
    "Depósito",
    "Deposito",
    "ودیعه",
    "Tiền đặt cọc"
  ],
  "Gesamtbetrag (inkl. MwSt.)": [
    "Total (incl. VAT)",
    "Toplam (KDV dahil)",
    "الإجمالي (شامل الضريبة)",
    "Łącznie (z VAT)",
    "Итого (с НДС)",
    "Разом (з ПДВ)",
    "Total (TVA incluse)",
    "Total (IVA incluido)",
    "Totale (IVA inclusa)",
    "مبلغ کل (با مالیات)",
    "Tổng tiền (gồm VAT)"
  ],
  "Nicht verfügbar": [
    "Unavailable",
    "Mevcut değil",
    "غير متاح",
    "Niedostępne",
    "Недоступно",
    "Недоступно",
    "Indisponible",
    "No disponible",
    "Non disponibile",
    "در دسترس نیست",
    "Không khả dụng"
  ],
  "Jetzt zahlungspflichtig bestellen": [
    "Place order with obligation to pay",
    "Ödeme yükümlülüğüyle sipariş ver",
    "اطلب الآن مع الالتزام بالدفع",
    "Zamów z obowiązkiem zapłaty",
    "Заказать с обязательством оплаты",
    "Замовити із зобов’язанням оплати",
    "Commander avec obligation de paiement",
    "Pedir con obligación de pago",
    "Ordina con obbligo di pagamento",
    "ثبت سفارش با تعهد پرداخت",
    "Đặt hàng có nghĩa vụ thanh toán"
  ],
  "Testbestellung bestätigen": [
    "Confirm test order",
    "Test siparişini onayla",
    "تأكيد الطلب التجريبي",
    "Potwierdź zamówienie testowe",
    "Подтвердить тестовый заказ",
    "Підтвердити тестове замовлення",
    "Confirmer la commande test",
    "Confirmar pedido de prueba",
    "Conferma ordine di prova",
    "تأیید سفارش آزمایشی",
    "Xác nhận đơn thử nghiệm"
  ],
  "Bestelldetails": [
    "Order details",
    "Sipariş ayrıntıları",
    "تفاصيل الطلب",
    "Szczegóły zamówienia",
    "Детали заказа",
    "Деталі замовлення",
    "Détails de la commande",
    "Detalles del pedido",
    "Dettagli ordine",
    "جزئیات سفارش",
    "Chi tiết đơn hàng"
  ],
  "Bestellhistorie": [
    "Order history",
    "Sipariş geçmişi",
    "سجل الطلبات",
    "Historia zamówień",
    "История заказов",
    "Історія замовлень",
    "Historique des commandes",
    "Historial de pedidos",
    "Cronologia ordini",
    "تاریخچه سفارش‌ها",
    "Lịch sử đơn hàng"
  ],
  "Zurück zum Shop": [
    "Back to shop",
    "Mağazaya dön",
    "العودة إلى المتجر",
    "Wróć do sklepu",
    "Вернуться в магазин",
    "Повернутися до магазину",
    "Retour à la boutique",
    "Volver a la tienda",
    "Torna al negozio",
    "بازگشت به فروشگاه",
    "Quay lại cửa hàng"
  ],
  "Abholung bei": [
    "Collect from",
    "Teslim alma yeri",
    "الاستلام من",
    "Odbiór w",
    "Самовывоз из",
    "Самовивіз із",
    "Retrait chez",
    "Recogida en",
    "Ritiro presso",
    "دریافت از",
    "Nhận tại"
  ],
  "Bei Abholung zu zahlen": [
    "Pay on collection",
    "Teslim alırken ödenecek",
    "الدفع عند الاستلام",
    "Płatne przy odbiorze",
    "Оплата при самовывозе",
    "Оплата при самовивозі",
    "À payer au retrait",
    "Pagar al recoger",
    "Da pagare al ritiro",
    "پرداخت هنگام دریافت",
    "Thanh toán khi nhận"
  ],
  "Danke für deine Bestellung!": [
    "Thank you for your order!",
    "Siparişin için teşekkürler!",
    "شكرًا لطلبك!",
    "Dziękujemy za zamówienie!",
    "Спасибо за заказ!",
    "Дякуємо за замовлення!",
    "Merci pour votre commande !",
    "¡Gracias por tu pedido!",
    "Grazie per il tuo ordine!",
    "از سفارش شما سپاسگزاریم!",
    "Cảm ơn bạn đã đặt hàng!"
  ],
  "Danke für Ihre Bestellung!": [
    "Thank you for your order!",
    "Siparişiniz için teşekkürler!",
    "شكرًا لطلبك!",
    "Dziękujemy za zamówienie!",
    "Спасибо за заказ!",
    "Дякуємо за замовлення!",
    "Merci pour votre commande !",
    "¡Gracias por su pedido!",
    "Grazie per il suo ordine!",
    "از سفارش شما سپاسگزاریم!",
    "Cảm ơn quý khách đã đặt hàng!"
  ],
  "Bestellnummer": [
    "Order number",
    "Sipariş numarası",
    "رقم الطلب",
    "Numer zamówienia",
    "Номер заказа",
    "Номер замовлення",
    "Numéro de commande",
    "Número de pedido",
    "Numero ordine",
    "شماره سفارش",
    "Mã đơn hàng"
  ],
  "Bestellfortschritt": [
    "Order progress",
    "Sipariş ilerlemesi",
    "تقدم الطلب",
    "Postęp zamówienia",
    "Ход заказа",
    "Перебіг замовлення",
    "Suivi de commande",
    "Progreso del pedido",
    "Avanzamento ordine",
    "پیشرفت سفارش",
    "Tiến trình đơn hàng"
  ],
  "Zahlung wird geprüft": [
    "Checking payment",
    "Ödeme kontrol ediliyor",
    "جارٍ التحقق من الدفع",
    "Sprawdzanie płatności",
    "Проверка оплаты",
    "Перевірка оплати",
    "Vérification du paiement",
    "Verificando pago",
    "Verifica pagamento",
    "در حال بررسی پرداخت",
    "Đang kiểm tra thanh toán"
  ],
  "Zahlung nicht bestätigt": [
    "Payment not confirmed",
    "Ödeme onaylanmadı",
    "لم يتم تأكيد الدفع",
    "Płatność niepotwierdzona",
    "Оплата не подтверждена",
    "Оплату не підтверджено",
    "Paiement non confirmé",
    "Pago no confirmado",
    "Pagamento non confermato",
    "پرداخت تأیید نشده",
    "Thanh toán chưa được xác nhận"
  ],
  "Anmelden": [
    "Sign in",
    "Giriş yap",
    "تسجيل الدخول",
    "Zaloguj się",
    "Войти",
    "Увійти",
    "Se connecter",
    "Iniciar sesión",
    "Accedi",
    "ورود",
    "Đăng nhập"
  ],
  "Schließen": [
    "Close",
    "Kapat",
    "إغلاق",
    "Zamknij",
    "Закрыть",
    "Закрити",
    "Fermer",
    "Cerrar",
    "Chiudi",
    "بستن",
    "Đóng"
  ],
  "E-Mail-Adresse": [
    "Email address",
    "E-posta adresi",
    "البريد الإلكتروني",
    "Adres e-mail",
    "Электронная почта",
    "Електронна пошта",
    "Adresse e-mail",
    "Correo electrónico",
    "Indirizzo e-mail",
    "نشانی ایمیل",
    "Địa chỉ email"
  ],
  "Code anfordern": [
    "Request code",
    "Kod iste",
    "طلب الرمز",
    "Poproś o kod",
    "Запросить код",
    "Запросити код",
    "Demander un code",
    "Solicitar código",
    "Richiedi codice",
    "درخواست کد",
    "Yêu cầu mã"
  ],
  "Bei Bringness anmelden": [
    "Sign in to Bringness",
    "Bringness’e giriş yap",
    "تسجيل الدخول إلى Bringness",
    "Zaloguj się do Bringness",
    "Войти в Bringness",
    "Увійти в Bringness",
    "Se connecter à Bringness",
    "Iniciar sesión en Bringness",
    "Accedi a Bringness",
    "ورود به Bringness",
    "Đăng nhập Bringness"
  ],
  "Anmelden oder registrieren": [
    "Sign in or register",
    "Giriş yap veya kaydol",
    "تسجيل الدخول أو إنشاء حساب",
    "Zaloguj się lub zarejestruj",
    "Войти или зарегистрироваться",
    "Увійти або зареєструватися",
    "Se connecter ou s’inscrire",
    "Iniciar sesión o registrarse",
    "Accedi o registrati",
    "ورود یا ثبت‌نام",
    "Đăng nhập hoặc đăng ký"
  ],
  "Gespeicherte Adressen": [
    "Saved addresses",
    "Kayıtlı adresler",
    "العناوين المحفوظة",
    "Zapisane adresy",
    "Сохранённые адреса",
    "Збережені адреси",
    "Adresses enregistrées",
    "Direcciones guardadas",
    "Indirizzi salvati",
    "نشانی‌های ذخیره‌شده",
    "Địa chỉ đã lưu"
  ],
  "Abmelden": [
    "Sign out",
    "Çıkış yap",
    "تسجيل الخروج",
    "Wyloguj się",
    "Выйти",
    "Вийти",
    "Se déconnecter",
    "Cerrar sesión",
    "Esci",
    "خروج",
    "Đăng xuất"
  ],
  "Kundenkonto": [
    "Customer account",
    "Müşteri hesabı",
    "حساب العميل",
    "Konto klienta",
    "Аккаунт клиента",
    "Обліковий запис клієнта",
    "Compte client",
    "Cuenta de cliente",
    "Account cliente",
    "حساب مشتری",
    "Tài khoản khách hàng"
  ],
  "Vorname": [
    "First name",
    "Ad",
    "الاسم الأول",
    "Imię",
    "Имя",
    "Ім’я",
    "Prénom",
    "Nombre",
    "Nome",
    "نام",
    "Tên"
  ],
  "Nachname": [
    "Last name",
    "Soyad",
    "اسم العائلة",
    "Nazwisko",
    "Фамилия",
    "Прізвище",
    "Nom",
    "Apellidos",
    "Cognome",
    "نام خانوادگی",
    "Họ"
  ],
  "Name": [
    "Name",
    "Ad",
    "الاسم",
    "Imię i nazwisko",
    "Имя",
    "Ім’я",
    "Nom",
    "Nombre",
    "Nome",
    "نام",
    "Tên"
  ],
  "Straße und Hausnummer": [
    "Street and house number",
    "Sokak ve kapı numarası",
    "الشارع ورقم المنزل",
    "Ulica i numer domu",
    "Улица и номер дома",
    "Вулиця та номер будинку",
    "Rue et numéro",
    "Calle y número",
    "Via e numero civico",
    "خیابان و پلاک",
    "Đường và số nhà"
  ],
  "PLZ": [
    "Postcode",
    "Posta kodu",
    "الرمز البريدي",
    "Kod pocztowy",
    "Индекс",
    "Поштовий індекс",
    "Code postal",
    "Código postal",
    "CAP",
    "کد پستی",
    "Mã bưu chính"
  ],
  "Ort": [
    "City",
    "Şehir",
    "المدينة",
    "Miejscowość",
    "Город",
    "Місто",
    "Ville",
    "Ciudad",
    "Città",
    "شهر",
    "Thành phố"
  ],
  "Telefon": [
    "Phone",
    "Telefon",
    "الهاتف",
    "Telefon",
    "Телефон",
    "Телефон",
    "Téléphone",
    "Teléfono",
    "Telefono",
    "تلفن",
    "Điện thoại"
  ],
  "Hauptadresse speichern": [
    "Save primary address",
    "Ana adresi kaydet",
    "حفظ العنوان الرئيسي",
    "Zapisz adres główny",
    "Сохранить основной адрес",
    "Зберегти основну адресу",
    "Enregistrer l’adresse principale",
    "Guardar dirección principal",
    "Salva indirizzo principale",
    "ذخیره نشانی اصلی",
    "Lưu địa chỉ chính"
  ],
  "Anmeldecode": [
    "Sign-in code",
    "Giriş kodu",
    "رمز تسجيل الدخول",
    "Kod logowania",
    "Код входа",
    "Код входу",
    "Code de connexion",
    "Código de acceso",
    "Codice di accesso",
    "کد ورود",
    "Mã đăng nhập"
  ],
  "Neuen Code anfordern": [
    "Request a new code",
    "Yeni kod iste",
    "طلب رمز جديد",
    "Poproś o nowy kod",
    "Запросить новый код",
    "Запросити новий код",
    "Demander un nouveau code",
    "Solicitar nuevo código",
    "Richiedi nuovo codice",
    "درخواست کد جدید",
    "Yêu cầu mã mới"
  ],
  "Testbestellung – keine echte Abbuchung.": [
    "Test order – no actual charge.",
    "Test siparişi – gerçek ödeme yok.",
    "طلب تجريبي – لا خصم فعلي.",
    "Zamówienie testowe – bez rzeczywistej opłaty.",
    "Тестовый заказ — без списания.",
    "Тестове замовлення — без списання.",
    "Commande test – aucun débit réel.",
    "Pedido de prueba – sin cargo real.",
    "Ordine di prova – nessun addebito reale.",
    "سفارش آزمایشی – بدون برداشت واقعی.",
    "Đơn thử nghiệm – không thu tiền thật."
  ],
  "Keine Zahlung (Testbetrieb)": [
    "No payment (test mode)",
    "Ödeme yok (test modu)",
    "لا دفع (وضع تجريبي)",
    "Bez płatności (tryb testowy)",
    "Без оплаты (тестовый режим)",
    "Без оплати (тестовий режим)",
    "Aucun paiement (mode test)",
    "Sin pago (modo de prueba)",
    "Nessun pagamento (modalità test)",
    "بدون پرداخت (حالت آزمایشی)",
    "Không thanh toán (chế độ thử nghiệm)"
  ],
  "Online-Zahlung beim Zahlungsanbieter": [
    "Online payment via payment provider",
    "Ödeme sağlayıcısıyla çevrimiçi ödeme",
    "الدفع الإلكتروني عبر مزود الدفع",
    "Płatność online przez operatora",
    "Онлайн-оплата через провайдера",
    "Онлайн-оплата через провайдера",
    "Paiement en ligne via le prestataire",
    "Pago en línea mediante el proveedor",
    "Pagamento online tramite il fornitore",
    "پرداخت آنلاین از طریق ارائه‌دهنده",
    "Thanh toán trực tuyến qua nhà cung cấp"
  ],
  "Bestellung derzeit nicht verfügbar": [
    "Ordering currently unavailable",
    "Şu anda sipariş verilemiyor",
    "الطلب غير متاح حاليًا",
    "Zamawianie obecnie niedostępne",
    "Заказ пока недоступен",
    "Замовлення наразі недоступне",
    "Commande actuellement indisponible",
    "Pedidos no disponibles actualmente",
    "Ordini al momento non disponibili",
    "سفارش در حال حاضر در دسترس نیست",
    "Hiện không thể đặt hàng"
  ],
  "Zeit nicht hinterlegt": [
    "Time not specified",
    "Süre belirtilmedi",
    "الوقت غير محدد",
    "Nie podano czasu",
    "Время не указано",
    "Час не вказано",
    "Horaire non renseigné",
    "Tiempo no indicado",
    "Orario non indicato",
    "زمان مشخص نشده",
    "Chưa có thời gian"
  ],
  "Geöffnet": [
    "Open",
    "Açık",
    "مفتوح",
    "Otwarte",
    "Открыто",
    "Відчинено",
    "Ouvert",
    "Abierto",
    "Aperto",
    "باز",
    "Đang mở"
  ],
  "Liefergebühr": [
    "Delivery fee",
    "Teslimat ücreti",
    "رسوم التوصيل",
    "Opłata za dostawę",
    "Стоимость доставки",
    "Вартість доставки",
    "Frais de livraison",
    "Gastos de entrega",
    "Costo di consegna",
    "هزینه ارسال",
    "Phí giao hàng"
  ],
  "Abholen": [
    "Collect",
    "Gel al",
    "استلام",
    "Odbierz",
    "Забрать",
    "Забрати",
    "Retirer",
    "Recoger",
    "Ritira",
    "دریافت",
    "Đến nhận"
  ]
});
  Object.assign(additions, {
    'Impressum des Händlers':['Merchant legal notice','Satıcı künyesi','البيانات القانونية للتاجر','Dane prawne sprzedawcy','Юридическая информация продавца','Юридична інформація продавця','Mentions légales du commerçant','Aviso legal del comercio','Note legali del venditore','اطلاعات حقوقی فروشنده','Thông tin pháp lý của người bán'],
    'Impressum Bringness-Lieferdienst':['Bringness delivery legal notice','Bringness teslimat hizmeti künyesi','البيانات القانونية لخدمة توصيل Bringness','Dane prawne usługi dostawy Bringness','Юридическая информация службы доставки Bringness','Юридична інформація служби доставки Bringness','Mentions légales de Bringness Livraison','Aviso legal de reparto Bringness','Note legali del servizio di consegna Bringness','اطلاعات حقوقی سرویس تحویل Bringness','Thông tin pháp lý dịch vụ giao hàng Bringness'],
    'Datenschutz':['Privacy','Gizlilik','الخصوصية','Prywatność','Конфиденциальность','Конфіденційність','Confidentialité','Privacidad','Privacy','حریم خصوصی','Quyền riêng tư'],
    'Rechtliche Informationen':['Legal information','Yasal bilgiler','المعلومات القانونية','Informacje prawne','Юридическая информация','Юридична інформація','Informations légales','Información legal','Informazioni legali','اطلاعات حقوقی','Thông tin pháp lý'],
    'Rechtliches zum Bringness-Lieferdienst':['Bringness delivery legal information','Bringness teslimat hizmeti yasal bilgileri','المعلومات القانونية لخدمة توصيل Bringness','Informacje prawne usługi dostawy Bringness','Юридическая информация службы доставки Bringness','Юридична інформація служби доставки Bringness','Informations légales de Bringness Livraison','Información legal de reparto Bringness','Informazioni legali del servizio di consegna Bringness','اطلاعات حقوقی سرویس تحویل Bringness','Thông tin pháp lý dịch vụ giao hàng Bringness'],
    'Die Anbieterangaben sind noch nicht vollständig hinterlegt.':['The provider’s details are not yet complete.','Sağlayıcının bilgileri henüz tam değil.','بيانات مقدم الخدمة غير مكتملة بعد.','Dane usługodawcy nie są jeszcze kompletne.','Данные поставщика пока неполные.','Дані постачальника ще неповні.','Les informations du prestataire sont encore incomplètes.','Los datos del proveedor aún están incompletos.','I dati del fornitore non sono ancora completi.','اطلاعات ارائه‌دهنده هنوز کامل نیست.','Thông tin của nhà cung cấp chưa đầy đủ.']
  });
  for (const [source,values] of Object.entries(additions)) {
    if (sources.includes(source)) { const i = sources.indexOf(source); codes.slice(1).forEach((code,j)=>{rows[code][i]=values[j]}); continue; }
    sources.push(source);
    codes.slice(1).forEach((code,i)=>rows[code].push(values[i]));
  }
  const heroTitles = {
    de:['Entdecke deinen Geschmack.','Frische für jeden Tag.','Kleine Dinge. Schnell gefunden.','Blumen, die Freude machen.','Dein Stil. Deine Auswahl.'],
    en:['Find your next favourite.','Fresh essentials, every day.','Everyday essentials, close by.','Flowers that make you smile.','Your style. Your choice.'],
    tr:['Yeni favorini keşfet.','Her gün taptaze.','Günlük ihtiyaçların, yakınında.','Mutluluk veren çiçekler.','Senin tarzın. Senin seçimin.'],
    ar:['اكتشف مذاقك المفضل.','طازج لكل يوم.','احتياجاتك اليومية بالقرب منك.','زهور تنشر الفرح.','أسلوبك. اختيارك.'],
    pl:['Odkryj swój ulubiony smak.','Świeżość na każdy dzień.','Codzienne potrzeby blisko Ciebie.','Kwiaty, które cieszą.','Twój styl. Twój wybór.'],
    ru:['Откройте любимый вкус.','Свежесть каждый день.','Всё необходимое рядом.','Цветы, которые радуют.','Ваш стиль. Ваш выбор.'],
    uk:['Відкрийте улюблений смак.','Свіжість щодня.','Усе необхідне поруч.','Квіти, що дарують радість.','Ваш стиль. Ваш вибір.'],
    fr:['Découvrez votre prochain coup de cœur.','La fraîcheur au quotidien.','Les essentiels, près de chez vous.','Des fleurs qui font sourire.','Votre style. Votre choix.'],
    es:['Descubre tu próximo favorito.','Frescura para cada día.','Lo esencial, cerca de ti.','Flores que alegran el día.','Tu estilo. Tu elección.'],
    it:['Scopri il tuo prossimo preferito.','Freschezza ogni giorno.','Le cose di ogni giorno, vicino a te.','Fiori che regalano un sorriso.','Il tuo stile. La tua scelta.'],
    fa:['طعم محبوبت را پیدا کن.','تازگی برای هر روز.','نیازهای روزمره در نزدیکی شما.','گل‌هایی برای شادی.','سبک تو. انتخاب تو.'],
    vi:['Khám phá hương vị yêu thích.','Tươi ngon mỗi ngày.','Đồ dùng thiết yếu ngay gần bạn.','Những bông hoa mang niềm vui.','Phong cách của bạn. Lựa chọn của bạn.']
  };
  const key = 'bringness-delivery-language';
  let language = 'de';
  try { const saved = localStorage.getItem(key); if (codes.includes(saved)) language = saved; } catch {}
  const originals = new WeakMap();
  const dictionary = new Map(sources.map((s,i)=>[s,i]));
  const scope = 'header,.intro,.shop-categories,#restaurantDiscovery,#restaurantControls,#restaurantToolbar,#restaurantHighlights,#results-heading,#status,#restaurantCount,.restaurant-closed-badge,#restaurants .restaurant-shop-link p,#storefrontFavorite,#storefrontTerms,#shopOpeningNotice,#storefrontMenuHeading,.shop-search,.shop-menu-tools,#shopSearchEmpty,#demoBasket,#orderReview,#testTracking,#customerLogin,#customerProfile,#orderHistory,#customerTools,.delivery-legal-footer,#orderingCookieNotice,.fashion-availability,.fashion-details > button,.shop-product-tax';
  // Never translate merchant/customer data via the UI dictionary.
  const originalContent = '#storefrontName,#shopOffer,#storefrontCategories,#storefrontMenu .shop-product-description,#storefrontMenu .shop-product-name,#basketItems,#basketRestaurant,#orderReviewItems,#orderReviewShop,#pickupConfirmationShop,#confirmationItems,#orderHistoryList,#customerProfileList,#storefrontContact,#orderReviewAddress,.fashion-details h2,.fashion-details > p:not(.fashion-availability)';
  const resultLabels = {
    en:['restaurant','restaurants','shop','shops','min'], tr:['restoran','restoran','mağaza','mağaza','dk'],
    ar:['مطعم','مطاعم','متجر','متاجر','دقيقة'], pl:['restauracja','restauracje','sklep','sklepy','min'],
    ru:['ресторан','рестораны','магазин','магазины','мин'], uk:['ресторан','ресторани','магазин','магазини','хв'],
    fr:['restaurant','restaurants','boutique','boutiques','min'], es:['restaurante','restaurantes','tienda','tiendas','min'],
    it:['ristorante','ristoranti','negozio','negozi','min'], fa:['رستوران','رستوران','فروشگاه','فروشگاه','دقیقه'],
    vi:['nhà hàng','nhà hàng','cửa hàng','cửa hàng','phút']
  };
  function translated(source) {
    const labels = resultLabels[language];
    if (labels) {
      const isolate = value => ['ar','fa'].includes(language) ? `\u2066${value}\u2069` : value;
      const vat = /^Davon MwSt\. auf Artikel \(([^)]+)\)$/.exec(source);
      if (vat) return translated('Davon MwSt. auf Artikel') + ' (' + isolate(vat[1]) + ')';
      const location = /^(Liefer-PLZ|Abhol-PLZ) (\d{5})(?: · (Lieferung|Abholung) ca\. (\d+) Min\.)?$/.exec(source);
      if (location) return translated(location[1]) + ' ' + isolate(location[2]) + (location[3] ? ' · ' + translated(location[3]) + ' ~' + isolate(location[4]) + ' ' + labels[4] : '');
      const wait = /^(?:(Lieferung|Abholung) )?ca\. (\d+) Min\.$/.exec(source);
      if (wait) return (wait[1] ? translated(wait[1]) + ' ' : '') + '~' + isolate(wait[2]) + ' ' + labels[4];
      const step = /^([✓23]) (Warenkorb|Bestellübersicht|Bestätigung)$/.exec(source);
      if (step) return step[1] + ' ' + translated(step[2]);
      const reference = /^(?:Ihre )?Bestellnummer: (.+)$/.exec(source);
      if (reference) return translated('Bestellnummer') + ': ' + isolate(reference[1]);
      const fee = /^(Liefergebühr|Mindestbestellwert) (.+)$/.exec(source);
      if (fee) return translated(fee[1]) + ' ' + isolate(fee[2]);
      const count = /^(\d+) (Restaurants?|Shops?)$/.exec(source);
      if (count) return isolate(count[1]) + ' ' + labels[(count[2].startsWith('Shop') ? 2 : 0) + (count[1] === '1' ? 0 : 1)];
      const delivery = /^(.+) Min\. · (.+) Lieferung · Mindestbestellwert (.+)$/.exec(source);
      if (delivery) return `${isolate(delivery[1])} ${labels[4]} · ${translated('Lieferung')} ${isolate(delivery[2])} · ${translated('Mindestbestellwert')} ${isolate(delivery[3])}`;
      const pickup = /^Abholung in (.+) Min\.$/.exec(source);
      if (pickup) return `${translated('Abholung')} · ${isolate(pickup[1])} ${labels[4]}`;
    }
    return language === 'de' ? source : rows[language]?.[dictionary.get(source)] || source;
  }
  function update() {
    if (document.documentElement.lang !== language) document.documentElement.lang = language;
    const direction = ['ar','fa'].includes(language) ? 'rtl' : 'ltr';
    if (document.documentElement.dir !== direction) document.documentElement.dir = direction;
    if (select.value !== language) select.value = language;
    const categoryKeys = ['essen','lebensmittel','kiosk','blumen','mode'];
    const currentCategory = categoryKeys.indexOf(document.body.dataset.category || 'essen');
    const hero = document.getElementById('discoveryTitle');
    if (hero) {
      const saveTaste = document.body.dataset.category === 'save-taste';
      const title = saveTaste ? 'Save & Taste' : heroTitles[language][Math.max(0,currentCategory)];
      if (hero.textContent !== title) hero.textContent = title;
      const link = document.getElementById('discoveryLink');
      const categoryLabel = ['Essen','Lebensmittel','Kiosk & Presse','Blumen','Mode'][Math.max(0,currentCategory)];
      const linkText = saveTaste ? translated('Abholung') : currentCategory > 0 ? translated(categoryLabel) + ' →' : translated('Alle Restaurants entdecken →');
      if (link && link.textContent !== linkText) link.textContent = linkText;
    }
    const flag = document.getElementById('languageFlag');
    if (flag.className !== 'language-flag flag-' + language) flag.className = 'language-flag flag-' + language;
    const flagPath = '/bestellen/flags/' + language + '.svg';
    if (flag.getAttribute('src') !== flagPath) flag.setAttribute('src',flagPath);
    document.querySelector('#orderingLanguage').hidden = false;
    for (const root of document.querySelectorAll(scope)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (node.parentElement.closest('#languageSelect,svg,script,style,#languageFlag') || node.parentElement.closest(originalContent)) continue;
        const current = node.textContent.trim();
        const prior = originals.get(node);
        let source = prior && current === prior.rendered ? prior.source : current;
        if (!prior && translated(source) === source) continue;
        const target = translated(source);
        if (current !== target) node.textContent = node.textContent.replace(current,target);
        originals.set(node,{source,rendered:target});
      }
      for (const el of [root, ...root.querySelectorAll('[placeholder],[aria-label]')]) {
        if (el.closest('#languageSelect') || el.closest(originalContent)) continue;
        const previous = originals.get(el) || {};
        for (const attr of ['placeholder','aria-label']) {
          const value = el.getAttribute(attr); if (!value) continue;
          const old = previous[attr];
          const source = old && value === old.rendered ? old.source : value;
          if (!dictionary.has(source)) continue;
          const target = translated(source);
          if (value !== target) el.setAttribute(attr,target);
          previous[attr] = {source,rendered:target};
        }
        originals.set(el,previous);
      }
    }
  }
  select.addEventListener('change',()=>{language=codes.includes(select.value)?select.value:'de';try{localStorage.setItem(key,language)}catch{}update()});
  const observer = new MutationObserver(records => {
    if (!window.document) return;
    if (records.some(record => {
      const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      return !element?.closest('#addressSuggestions,#addressMessage');
    })) update();
  });
  observer.observe(document.body,{childList:true,subtree:true,characterData:true});
  update();
})();
