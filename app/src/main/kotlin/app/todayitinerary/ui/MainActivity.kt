package app.todayitinerary.ui

import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.recyclerview.widget.LinearLayoutManager
import app.todayitinerary.R
import app.todayitinerary.TodayApp
import app.todayitinerary.data.ItineraryDocument
import app.todayitinerary.data.ItineraryFormatException
import app.todayitinerary.data.ItineraryRepository
import app.todayitinerary.data.Task
import app.todayitinerary.databinding.ActivityMainBinding
import app.todayitinerary.widget.WidgetUpdater
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

class MainActivity : AppCompatActivity() {
    private lateinit var binding: ActivityMainBinding
    private lateinit var adapter: TaskAdapter
    private val repo: ItineraryRepository
        get() = (application as TodayApp).repository

    private var day: LocalDate = LocalDate.now()
    private var visibleMonth: YearMonth = YearMonth.from(day)
    private var transparencyPreview: Int? = null

    private val onDataChanged = {
        if (!isDestroyed) render()
    }

    private val exportLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/json"),
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        try {
            val json = repo.sync.exportItineraryJson()
            contentResolver.openOutputStream(uri)?.use { stream ->
                stream.write(json.toByteArray(Charsets.UTF_8))
            } ?: error("无法写入")
            toast(R.string.exported)
        } catch (error: Exception) {
            toast(error.message ?: getString(R.string.export_failed))
        }
    }

    private val importLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        try {
            val text = contentResolver.openInputStream(uri)?.use { input ->
                val bytes = input.readBytes()
                if (bytes.size > MAX_IMPORT_BYTES) {
                    throw ItineraryFormatException("文件太大")
                }
                bytes.toString(Charsets.UTF_8)
            } ?: throw ItineraryFormatException(getString(R.string.import_failed))
            repo.sync.importItineraryJson(text)
            toast(R.string.imported)
        } catch (error: ItineraryFormatException) {
            toast(error.message ?: getString(R.string.import_failed))
        } catch (_: Exception) {
            toast(R.string.import_failed)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        day = savedInstanceState?.getString(STATE_DAY)?.let {
            runCatching { LocalDate.parse(it) }.getOrNull()
        } ?: LocalDate.now()
        visibleMonth = savedInstanceState?.getString(STATE_MONTH)?.let {
            runCatching { YearMonth.parse(it) }.getOrNull()
        } ?: YearMonth.from(day)
        if (savedInstanceState == null) applyLaunch(intent)

        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WALLPAPER)
        window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(binding.content) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            val density = resources.displayMetrics.density
            view.setPadding(
                bars.left + (16 * density).toInt(),
                bars.top + (8 * density).toInt(),
                bars.right + (16 * density).toInt(),
                bars.bottom + (8 * density).toInt(),
            )
            insets
        }
        adapter = TaskAdapter(
            onToggle = { task -> repo.mutate { it.toggle(day.toString(), task.id) } },
            onDelete = { task -> confirmDelete(task) },
            onEdit = { task -> edit(task) },
        )
        binding.list.layoutManager = LinearLayoutManager(this)
        binding.list.adapter = adapter
        binding.monthGrid.onPick = { picked ->
            day = picked
            render()
        }
        binding.monthPrev.setOnClickListener {
            visibleMonth = visibleMonth.minusMonths(1)
            render()
        }
        binding.monthNext.setOnClickListener {
            visibleMonth = visibleMonth.plusMonths(1)
            render()
        }
        binding.todayChip.setOnClickListener { showToday() }
        binding.themeButton.setOnClickListener {
            val next = if (repo.snapshot().isDark()) ItineraryDocument.THEME_LIGHT else ItineraryDocument.THEME_DARK
            repo.mutate { it.setTheme(next) }
        }
        binding.infoButton.setOnClickListener {
            showWidgetHelp(repo.snapshot().isDark()) { openSync() }
        }
        binding.transparencyButton.setOnClickListener { openTransparency() }
        binding.addNew.setOnClickListener { addNew() }
        binding.addNewEmpty.setOnClickListener { addNew() }
        render()
    }

    override fun onStart() {
        super.onStart()
        repo.addListener(onDataChanged)
        render()
        WidgetUpdater.refresh(this)
    }

    override fun onStop() {
        repo.removeListener(onDataChanged)
        super.onStop()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (applyLaunch(intent)) render()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(STATE_DAY, day.toString())
        outState.putString(STATE_MONTH, visibleMonth.toString())
    }

    private fun applyLaunch(intent: Intent): Boolean {
        val opened = intent.getStringExtra(EXTRA_OPEN_DAY)?.let {
            runCatching { LocalDate.parse(it) }.getOrNull()
        }
        if (opened != null) {
            day = opened
            visibleMonth = YearMonth.from(opened)
            return true
        }
        if (intent.getBooleanExtra(EXTRA_SHOW_TODAY, false)) {
            day = LocalDate.now()
            visibleMonth = YearMonth.from(day)
            return true
        }
        return false
    }

    private fun showToday() {
        day = LocalDate.now()
        visibleMonth = YearMonth.from(day)
        render()
    }

    private fun render() {
        val today = LocalDate.now()
        val snapshot = repo.snapshot()
        val dark = snapshot.isDark()
        val transparency = transparencyPreview ?: snapshot.transparency()
        val tasks = snapshot.tasks(day.toString())
        paintChrome(dark, transparency)
        binding.yearLabel.text = day.year.toString()
        binding.dayNumber.text = day.dayOfMonth.toString()
        binding.monthName.text = MONTHS[day.monthValue - 1]
        binding.weekdayLabel.text = day.format(DateTimeFormatter.ofPattern("EEEE", Locale.CHINA))
        binding.monthTitle.text = "${visibleMonth.year}年${visibleMonth.monthValue}月"
        binding.monthGrid.month = visibleMonth
        binding.monthGrid.selected = day
        binding.monthGrid.today = today
        binding.monthGrid.dark = dark
        binding.transparencyButton.text = transparency.toString()
        binding.addNewEmpty.visibility = if (tasks.isEmpty()) View.VISIBLE else View.GONE
        binding.addNew.visibility = if (tasks.isEmpty()) View.GONE else View.VISIBLE
        binding.themeButton.setText(if (dark) R.string.theme_to_light else R.string.theme_to_dark)
        binding.themeButton.contentDescription = getString(
            if (dark) R.string.theme_to_light_cd else R.string.theme_to_dark_cd,
        )
        adapter.submit(tasks, dark)
    }

    private fun paintChrome(dark: Boolean, transparency: Int) {
        binding.backdrop.setLook(dark, transparency)
        val panel = GlassLook.panel(this, dark, transparency)
        binding.calendarCard.background = panel
        binding.listCard.background = GlassLook.panel(this, dark, transparency)
        val text = GlassColors.text(dark)
        val muted = if (dark) 0xFFC5CEDD.toInt() else GlassColors.muted(false)
        binding.title.setTextColor(text)
        binding.yearLabel.setTextColor(muted)
        binding.dayNumber.setTextColor(text)
        binding.monthName.setTextColor(text)
        binding.weekdayLabel.setTextColor(text)
        binding.monthTitle.setTextColor(muted)
        binding.monthPrev.setTextColor(text)
        binding.monthNext.setTextColor(text)
        binding.infoButton.setTextColor(text)
        binding.transparencyButton.setTextColor(text)
        binding.themeButton.setTextColor(text)
        binding.addNewEmpty.setTextColor(text)
        binding.addNew.setTextColor(if (dark) 0xFF8ECAFF.toInt() else GlassColors.accent)
        binding.themeButton.setBackgroundResource(if (dark) R.drawable.bg_glass_chip_dark else R.drawable.bg_glass_chip_light)
        window.decorView.setBackgroundColor(Color.TRANSPARENT)
        val controller = WindowCompat.getInsetsController(window, binding.root)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
    }

    private fun addNew() {
        val dark = repo.snapshot().isDark()
        showTaskEditor(
            dark = dark,
            task = Task(id = "", title = "", note = "", time = null, done = false, createdAt = ""),
            heading = getString(R.string.new_task),
        ) { title, note, time ->
            repo.mutate { it.addTask(day.toString(), title, note, time) }
        }
    }

    private fun edit(task: Task) {
        showTaskEditor(repo.snapshot().isDark(), task) { title, note, time ->
            var missing = false
            repo.mutate { doc ->
                if (!doc.updateTask(day.toString(), task.id, title, note, time)) missing = true
            }
            if (missing) throw IllegalArgumentException(getString(R.string.task_missing))
        }
    }

    private fun confirmDelete(task: Task) {
        showConfirm(
            dark = repo.snapshot().isDark(),
            title = getString(R.string.delete_title),
            message = task.title.ifBlank { "（无标题）" },
            confirm = getString(R.string.delete),
        ) {
            repo.mutate { it.delete(day.toString(), task.id) }
        }
    }

    private fun openTransparency() {
        val start = transparencyPreview ?: repo.snapshot().transparency()
        showTransparency(
            dark = repo.snapshot().isDark(),
            value = start,
            onChange = { value ->
                transparencyPreview = value
                render()
            },
            onDone = { value ->
                transparencyPreview = null
                repo.mutate { it.setTransparency(value) }
            },
        )
    }

    private fun openSync() {
        showSyncDialog(
            dark = repo.snapshot().isDark(),
            status = repo.sync.syncWithComputer(),
            onExport = { exportLauncher.launch("itinerary.json") },
            onImport = {
                importLauncher.launch(arrayOf("application/json", "text/*", "application/octet-stream"))
            },
        )
    }

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    private fun toast(id: Int) = toast(getString(id))

    companion object {
        const val EXTRA_SHOW_TODAY = "show_today"
        const val EXTRA_OPEN_DAY = "open_day"
        private const val STATE_DAY = "day"
        private const val STATE_MONTH = "month"
        private const val MAX_IMPORT_BYTES = 2_000_000
        private val MONTHS = arrayOf(
            "一月", "二月", "三月", "四月", "五月", "六月",
            "七月", "八月", "九月", "十月", "十一月", "十二月",
        )
    }
}
