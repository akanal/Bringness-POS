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
    'Bestellort ändern':['Change location','Sipariş konumunu değiştir','تغيير موقع الطلب','Zmień lokalizację','Изменить адрес','Змінити адресу','Changer le lieu','Cambiar ubicación','Cambia posizione','تغییر محل سفارش','Đổi địa điểm'],
    'Testshop · Keine Bestellungen möglich':['Test shop · Ordering unavailable','Test mağazası · Sipariş verilemez','متجر تجريبي · الطلب غير متاح','Sklep testowy · Zamówienia niedostępne','Тестовый магазин · Заказы недоступны','Тестовий магазин · Замовлення недоступні','Boutique de test · Commandes indisponibles','Tienda de prueba · Pedidos no disponibles','Negozio di prova · Ordini non disponibili','فروشگاه آزمایشی · سفارش غیرفعال است','Cửa hàng thử nghiệm · Không thể đặt hàng'],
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
  for (const [source,values] of Object.entries(additions)) {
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
  const scope = 'header,.intro,.shop-categories,#restaurantDiscovery,#restaurantControls,#restaurantToolbar,#restaurantHighlights,#results-heading,#status,#restaurantCount,#restaurantEmptyActions,#restaurants .restaurant-shop-link p';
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
      const title = heroTitles[language][Math.max(0,currentCategory)];
      if (hero.textContent !== title) hero.textContent = title;
      const link = document.getElementById('discoveryLink');
      const categoryLabel = ['Essen','Lebensmittel','Kiosk & Presse','Blumen','Mode'][Math.max(0,currentCategory)];
      const linkText = currentCategory > 0 ? translated(categoryLabel) + ' →' : translated('Alle Restaurants entdecken →');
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
        if (node.parentElement.closest('#languageSelect,svg,script,style,#languageFlag')) continue;
        const current = node.textContent.trim();
        const prior = originals.get(node);
        let source = prior && current === prior.rendered ? prior.source : current;
        if (!prior && translated(source) === source) continue;
        const target = translated(source);
        if (current !== target) node.textContent = node.textContent.replace(current,target);
        originals.set(node,{source,rendered:target});
      }
      for (const el of root.querySelectorAll('[placeholder],[aria-label]')) {
        if (el.closest('#languageSelect')) continue;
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
    if (records.some(record => {
      const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      return !element?.closest('#addressSuggestions,#addressMessage');
    })) update();
  });
  observer.observe(document.body,{childList:true,subtree:true,characterData:true});
  update();
})();
