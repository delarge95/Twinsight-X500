#if UNITY_STANDALONE
using UnityEngine;
using UnityEngine.UIElements;

namespace WebGL.UI.Desktop
{
    /// <summary>
    /// PC only. The TwinSight brand, "la línea": a line that splits the drone (paper, solid) from its digital twin (ink, outline). Rules and
    /// source of the drawings: desarrollo/landing/MARCA.md and marca.mjs in the landing repo. The letters are drawn, not a font.
    /// </summary>
    internal static class Brand
    {
        // TwinSightTokens.uss: --ts-color-brand-paper, --ts-color-surface-canvas, --ts-color-brand
        public static readonly Color Paper = new Color32(0xD8, 0xDC, 0xDF, 255);
        public static readonly Color Ink = new Color32(0x0C, 0x0D, 0x0E, 255);
        public static readonly Color Line = new Color32(0xFF, 0x6A, 0x1A, 255);

        /// <summary>The start screen: paper on the left, ink on the right, the line in the middle of the window and the name across it.</summary>
        public static void BuildHero(VisualElement root)
        {
            VisualElement hero = root.Q<VisualElement>("HeroContainer"), main = root.Q<VisualElement>("HeroMain"), title = root.Q<VisualElement>("HeroTitleContainer");
            VisualElement menu = root.Q<Button>("HeroExploreBtn")?.parent;
            if (hero == null || main == null || title == null || menu == null || root.Q("DkHeroRow") != null) return;
            hero.AddToClassList("dk-hero");
            Block(hero, 0, "dk-hero-paper");
            Block(hero, 1, "dk-hero-line");

            foreach (VisualElement old in title.Children()) old.style.display = DisplayStyle.None; // the glitch title and its scanlines
            var name = new BrandName(true);
            title.Add(name);
            void Fit()
            {
                // the gap between TWIN and SIGHT sits on the line, whatever the window and the interface size
                if (float.IsNaN(hero.layout.width) || hero.layout.width < 100f) return;
                float w = Mathf.Round(Mathf.Min(980f, hero.layout.width * 0.93f - 32f)), h = w * BrandData.H / BrandData.W;
                name.style.width = w;
                name.style.height = h;
                name.style.marginLeft = -w * BrandData.Cut / BrandData.W;
                title.style.height = h;
            }

            hero.RegisterCallback<GeometryChangedEvent>(_ => Fit());
            name.RegisterCallback<GeometryChangedEvent>(_ => Fit()); // the window may already be laid out when this is built
            title.SendToBack(); // name first, then the texts and the buttons, one on each side of the line

            var row = new VisualElement { name = "DkHeroRow", pickingMode = PickingMode.Ignore };
            row.AddToClassList("dk-hero-row");
            var text = new VisualElement { pickingMode = PickingMode.Ignore };
            text.AddToClassList("dk-hero-text");
            text.Add(root.Q<Label>("HeroTagline"));
            text.Add(root.Q<Label>("HeroSubtitle"));
            row.Add(text);
            row.Add(menu);
            menu.AddToClassList("dk-hero-menu");
            main.Add(row);
        }

        private static void Block(VisualElement parent, int at, string cls)
        {
            var e = new VisualElement { pickingMode = PickingMode.Ignore };
            e.AddToClassList(cls);
            parent.Insert(at, e);
        }

        public static void Rect(Painter2D p, Color c, float x, float y, float w, float h)
        {
            p.fillColor = c;
            p.BeginPath();
            p.MoveTo(new Vector2(x, y)); p.LineTo(new Vector2(x + w, y)); p.LineTo(new Vector2(x + w, y + h)); p.LineTo(new Vector2(x, y + h));
            p.ClosePath();
            p.Fill();
        }
    }

    /// <summary>The name. Solid in the USS colour (small sizes) or split: TWIN solid in ink over paper, SIGHT outlined in paper over ink.</summary>
    internal sealed class BrandName : VisualElement
    {
        private readonly bool _split;
        private Color _last;

        public BrandName(bool split)
        {
            _split = split;
            pickingMode = PickingMode.Ignore;
            AddToClassList("dk-brand-name");
            if (split) AddToClassList("dk-brand-name--split");
            generateVisualContent += Draw;
            RegisterCallback<CustomStyleResolvedEvent>(_ => { if (_last != resolvedStyle.color) MarkDirtyRepaint(); });
        }

        private void Draw(MeshGenerationContext ctx)
        {
            Rect r = contentRect;
            if (r.width < 4f) return;
            Painter2D p = ctx.painter2D;
            float k = r.width / BrandData.W;
            _last = resolvedStyle.color;
            p.lineJoin = LineJoin.Miter;
            for (int i = 0; i < BrandData.Letters.Length; i++)
            {
                bool solid = !_split || i < BrandData.TwinLetters;
                float[] q = BrandData.Letters[i];
                p.BeginPath();
                p.MoveTo(new Vector2(r.x + q[0] * k, r.y + q[1] * k));
                for (int j = 2; j < q.Length; j += 2) p.LineTo(new Vector2(r.x + q[j] * k, r.y + q[j + 1] * k));
                p.ClosePath();
                if (solid) { p.fillColor = _split ? Brand.Ink : _last; p.Fill(); }
                else { p.strokeColor = Brand.Paper; p.lineWidth = 1.4f; p.Stroke(); }
            }
        }
    }

    /// <summary>The symbol: the X500 in plan view, split by the line (same drawing as the icon of the .exe and the favicon of the web).</summary>
    internal sealed class BrandMark : VisualElement
    {
        public BrandMark()
        {
            pickingMode = PickingMode.Ignore;
            AddToClassList("dk-brand-mark");
            generateVisualContent += Draw;
        }

        private void Draw(MeshGenerationContext ctx)
        {
            Rect r = contentRect;
            float s = Mathf.Min(r.width, r.height) / 100f;
            if (s <= 0f) return;
            Painter2D p = ctx.painter2D;
            Brand.Rect(p, Brand.Paper, 0f, 0f, 50f * s, 100f * s);
            Brand.Rect(p, Brand.Ink, 50f * s, 0f, 50f * s, 100f * s);
            Vector2 At(float x, float y) => new Vector2((50f + (x - 50f) * 0.8f) * s, (50f + (y - 50f) * 0.8f) * s);
            float u = 0.8f * s;
            p.lineJoin = LineJoin.Miter;
            p.lineCap = LineCap.Butt;

            p.fillColor = Brand.Ink;
            foreach (float y in new[] { 21f, 79f }) { p.BeginPath(); p.Arc(At(21f, y), 18f * u, 0f, 360f); p.Fill(); }
            Arm(p, Brand.Ink, 13f * u, At(21f, 21f), At(45f, 45f), At(45f, 55f), At(21f, 79f));

            p.strokeColor = Brand.Paper;
            p.lineWidth = 7f * u;
            foreach (float y in new[] { 21f, 79f }) { p.BeginPath(); p.Arc(At(79f, y), 14.5f * u, 0f, 360f); p.ClosePath(); p.Stroke(); }
            Arm(p, Brand.Paper, 7f * u, At(68.75f, 31.25f), At(55f, 45f), At(55f, 55f), At(68.75f, 68.75f));

            Brand.Rect(p, Brand.Line, 47.5f * s, 0f, 5f * s, 100f * s);
        }

        private static void Arm(Painter2D p, Color c, float width, Vector2 a, Vector2 b, Vector2 d, Vector2 e)
        {
            p.strokeColor = c;
            p.lineWidth = width;
            p.BeginPath();
            p.MoveTo(a); p.LineTo(b); p.LineTo(d); p.LineTo(e);
            p.Stroke();
        }
    }
}
#endif
