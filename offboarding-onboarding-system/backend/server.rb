# frozen_string_literal: true

require 'dotenv/load'
require 'net/http'
require 'uri'
require 'sinatra'
require 'sinatra/json'
require 'rack/cors'
require 'rack/session/cookie'
require 'sequel'
require 'json'
require 'bcrypt'
require 'net/smtp'
require 'openssl'
require 'date'

puts 'SERVER.RB STARTED'
STDOUT.flush

set :bind, '0.0.0.0'
set :port, ENV.fetch('PORT', 8081).to_i
set :public_folder, File.expand_path('../frontend', __dir__)
set :show_exceptions, false
set :raise_errors, false

use Rack::Session::Cookie,
  key: 'app.session',
  path: '/',
  secret: ENV.fetch('SESSION_SECRET', 'change_me_to_a_long_random_secret'),
  same_site: :lax,
  httponly: true,
  secure: ENV.fetch('COOKIE_SECURE', 'false') == 'true'

use Rack::Cors do
  allow do
    origins(
      'http://127.0.0.1:5500',
      'http://localhost:5500',
      'http://127.0.0.1:8080',
      'http://localhost:8080',
      'http://localhost:3000',
      'http://localhost:8081',
      'http://127.0.0.1:8081'
    )

    resource '*',
      headers: :any,
      methods: %i[get post patch delete options],
      credentials: true
  end
end

def build_db_config
  config = {
    adapter: 'mysql2',
    host: ENV.fetch('DB_HOST', '127.0.0.1'),
    port: ENV.fetch('DB_PORT', 3306).to_i,
    database: ENV.fetch('DB_NAME', 'app_db'),
    user: ENV.fetch('DB_USER', 'app_user'),
    password: ENV.fetch('DB_PASSWORD', 'change_me'),
    encoding: 'utf8mb4',
    reconnect: true,
    test: false
  }

  disable_ssl = ENV.fetch('DB_DISABLE_SSL', 'true') == 'true'
  if disable_ssl
    config[:ssl_mode] = ENV.fetch('DB_SSL_MODE', 'DISABLED')
    config[:sslverify] = false
  end

  config
end

DB = Sequel.connect(build_db_config)

class Department < Sequel::Model(:departments)
  plugin :timestamps, update_on_create: true

  def to_h
    {
      id: id,
      name: name,
      is_active: !!is_active,
      sort_order: sort_order,
      created_at: created_at&.to_s,
      updated_at: updated_at&.to_s
    }
  end
end

class Employee < Sequel::Model(:employees)
  one_to_many :offboarding_items, key: :employee_id
  one_to_many :activity_logs, key: :employee_id

  ITEM_DEFS = [
    { key: 'ad_account',     name: 'AD Account' },
    { key: 'cloud',          name: 'Cloud' },
    { key: 'pst_backup',     name: 'PST Backup' },
    { key: 'desktop_backup', name: 'Desktop Backup' },
    { key: 'docs_backup',    name: 'Documents Backup' },
    { key: 'cloud_backup',   name: 'Cloud Backup' },
    { key: 'mail_account',   name: 'Mail Account' },
    { key: 'phone',          name: 'Phone' },
    { key: 'vpn',            name: 'VPN' },
    { key: 'directory',      name: 'Directory Record' },
    { key: 'system_record',  name: 'System Record' },
    { key: 'network_record', name: 'Network Record' },
    { key: 'asset_record',   name: 'Asset Record' }
  ].freeze

  def to_h(include_items: false)
    items = offboarding_items_dataset.order(:id).all
    completed_count = items.count { |i| %w[completed na].include?(i.status) }
    total_count = items.length
    progress = total_count.zero? ? 0 : ((completed_count.to_f / total_count) * 100).round

    current_status =
      if items.empty?
        status
      elsif items.all? { |i| %w[completed na].include?(i.status) }
        'completed'
      elsif items.any? { |i| i.status == 'not_received' }
        'missing'
      else
        'pending'
      end

    data = {
      id: id,
      full_name: full_name,
      department: department,
      position: position,
      location: location,
      exit_date: exit_date&.to_s,
      status: current_status,
      progress: progress,
      notes: notes,
      created_at: created_at&.to_s,
      updated_at: updated_at&.to_s
    }

    data[:items] = items.map(&:to_h) if include_items
    data
  end

  def recalculate_status!
    items = offboarding_items_dataset.all
    return if items.empty?

    statuses = items.map(&:status)

    new_status =
      if statuses.all? { |s| %w[completed na].include?(s) }
        'completed'
      elsif statuses.any? { |s| s == 'not_received' }
        'missing'
      else
        'pending'
      end

    update(status: new_status) if status != new_status
  end
end

class OffboardingItem < Sequel::Model(:offboarding_items)
  many_to_one :employee, key: :employee_id

  VALID = %w[completed pending not_received deleted na].freeze

  def to_h
    {
      id: id,
      employee_id: employee_id,
      item_name: item_name,
      item_key: item_key,
      status: status,
      notes: notes,
      updated_at: updated_at&.to_s
    }
  end
end

class ActivityLog < Sequel::Model(:activity_logs)
  def self.log(emp, field, old_v, new_v, operator)
    create(
      employee_id: emp&.id,
      employee_name: emp&.full_name,
      field_name: field,
      old_value: old_v.nil? ? nil : old_v.to_s,
      new_value: new_v.nil? ? nil : new_v.to_s,
      operator_name: operator,
      created_at: Time.now
    )
  end

  def to_h
    {
      id: id,
      employee_id: employee_id,
      employee_name: employee_name,
      field_name: field_name,
      old_value: old_value,
      new_value: new_value,
      operator_name: operator_name,
      created_at: created_at&.to_s
    }
  end
end

class Announcement < Sequel::Model(:announcements)
  def to_h
    {
      id: id,
      title: title,
      content: content,
      priority: priority,
      is_active: !!is_active,
      created_by: created_by,
      created_at: created_at&.to_s,
      updated_at: updated_at&.to_s
    }
  end
end

class User < Sequel::Model(:users)
  def password=(new_password)
    self.password_hash = BCrypt::Password.create(new_password)
  end

  def valid_password?(plain_password)
    BCrypt::Password.new(password_hash) == plain_password
  rescue BCrypt::Errors::InvalidHash
    false
  end

  def to_h
    {
      id: id,
      full_name: full_name,
      username: username,
      email: email,
      role: role,
      location: location,
      is_active: !!is_active,
      created_at: created_at&.to_s,
      updated_at: updated_at&.to_s
    }
  end
end

class OnboardingRequest < Sequel::Model(:onboarding_requests)
  COMPLETED_OVERALL_STATUSES = %w[delivery_done assigned].freeze
  CANCELLED_OVERALL_STATUSES = %w[training_failed delivery_failed].freeze
  IN_PROGRESS_OVERALL_STATUSES = %w[new sent_to_network training_scheduled delivery_pending].freeze

  def admin_category
    return 'completed' if COMPLETED_OVERALL_STATUSES.include?(overall_status.to_s)
    return 'cancelled' if CANCELLED_OVERALL_STATUSES.include?(overall_status.to_s)

    'in_progress'
  end

  def current_phase
    case overall_status.to_s
    when 'new' then 'Helpdesk Registration'
    when 'sent_to_network' then 'Waiting for Network Training'
    when 'training_scheduled' then 'Network Training Scheduled'
    when 'delivery_pending' then 'Waiting for Helpdesk Delivery'
    when 'assigned' then 'Asset Assignment Completed'
    when 'delivery_done' then 'Device Delivered'
    when 'training_failed' then 'Network Training Stage'
    when 'delivery_failed' then 'Helpdesk Delivery Stage'
    else 'Unknown'
    end
  end

  def cancellation_phase
    case overall_status.to_s
    when 'training_failed' then 'Network Training Stage'
    when 'delivery_failed' then 'Helpdesk Delivery Stage'
    else nil
    end
  end

  def cancellation_reason
    case overall_status.to_s
    when 'training_failed' then training_failure_reason.to_s.strip.empty? ? training_note : training_failure_reason
    when 'delivery_failed' then delivery_failure_reason.to_s.strip.empty? ? delivery_note : delivery_failure_reason
    else nil
    end
  end

  def progress_label
    case admin_category
    when 'completed'
      'Completed'
    when 'cancelled'
      "Cancelled (#{cancellation_phase || '-'})"
    else
      current_phase
    end
  end

  def to_h
    training_completed_at_value = self[:training_completed_at] rescue nil
    sms_sent_at_value = self[:sms_sent_at] rescue nil

    {
      id: id,
      full_name: full_name,
      department: department,
      position: position,
      location: location,
      requested_by: requested_by,
      requested_by_name: requested_by_name,
      network_notified: !!network_notified,
      network_notified_at: network_notified_at&.to_s,
      training_status: training_status,
      training_date: training_date&.to_s,
      training_time: training_time&.strftime('%H:%M'),
      phone_number: self[:phone_number],
      sms_sent_at: sms_sent_at_value&.strftime('%Y-%m-%d %H:%M'),
      sms_note: self[:sms_note],
      training_completed_at: training_completed_at_value&.strftime('%Y-%m-%d %H:%M'),
      training_note: training_note,
      training_failure_reason: training_failure_reason,
      network_user_id: network_user_id,
      network_user_name: network_user_name,
      delivery_status: delivery_status,
      delivery_note: delivery_note,
      delivery_failure_reason: delivery_failure_reason,
      helpdesk_user_id: helpdesk_user_id,
      helpdesk_user_name: helpdesk_user_name,
      overall_status: overall_status,
      admin_category: admin_category,
      current_phase: current_phase,
      progress_label: progress_label,
      cancellation_phase: cancellation_phase,
      cancellation_reason: cancellation_reason,
      created_at: created_at&.to_s,
      updated_at: updated_at&.to_s
    }
  end
end

before do
  content_type :json if request.path_info.start_with?('/api/') || request.path_info.start_with?('/debug-')
end

options '*' do
  200
end

helpers do
  EMAIL_REGEX = /\A[^@\s]+@[^@\s]+\.[^@\s]+\z/

  def json_body
    request.body.rewind
    raw = request.body.read
    return {} if raw.nil? || raw.strip.empty?

    JSON.parse(raw)
  rescue JSON::ParserError
    {}
  end

  def error_json(message, code = 400)
    payload = message.is_a?(Hash) ? message : { error: message }
    halt code, payload.to_json
  end

  def current_user
    return nil unless session[:user_id]
    @current_user ||= User[session[:user_id]]
  end

  def require_login!
    error_json('Unauthorized access', 401) unless current_user
  end

  def require_role!(*roles)
    require_login!
    error_json('You do not have permission for this action', 403) unless roles.include?(current_user.role)
  end

  def validate_email!(email, field_name = 'Email')
    error_json("#{field_name} is required", 422) if email.to_s.strip.empty?
    error_json("Invalid #{field_name.downcase}", 422) unless email.to_s.strip.match?(EMAIL_REGEX)
  end

  def normalize_date_filter_parts(year_value, month_value, day_value)
    year = year_value.to_s.strip
    month = month_value.to_s.strip
    day = day_value.to_s.strip

    return nil if year.empty?
    return nil unless year.match?(/\A\d{4}\z/)

    year_i = year.to_i
    month_i = nil
    day_i = nil

    unless month.empty?
      return nil unless month.match?(/\A\d{1,2}\z/)
      month_i = month.to_i
      return nil unless month_i.between?(1, 12)
    end

    unless day.empty?
      return nil if month_i.nil?
      return nil unless day.match?(/\A\d{1,2}\z/)
      day_i = day.to_i

      begin
        Date.new(year_i, month_i, day_i)
      rescue ArgumentError
        return nil
      end
    end

    {
      year: year_i,
      month: month_i,
      day: day_i
    }
  end

  def apply_structured_date_filter(ds, column, year_value, month_value, day_value)
    parts = normalize_date_filter_parts(year_value, month_value, day_value)
    return ds unless parts

    ds = ds.where(Sequel.function(:YEAR, column) => parts[:year])
    ds = ds.where(Sequel.function(:MONTH, column) => parts[:month]) if parts[:month]
    ds = ds.where(Sequel.function(:DAY, column) => parts[:day]) if parts[:day]
    ds
  end

  def ilike_prefix(column, query)
    Sequel.ilike(column, "#{query}%")
  end

  def ilike_contains(column, query)
    Sequel.ilike(column, "%#{query}%")
  end

  def apply_employee_search(ds, query)
    q = query.to_s.strip
    return ds if q.empty?

    ds.where(
      Sequel.|(
        ilike_prefix(:full_name, q),
        ilike_prefix(:department, q),
        ilike_prefix(:position, q),
        ilike_prefix(:location, q),
        ilike_contains(:notes, q)
      )
    )
  end

  def apply_onboarding_search(ds, query)
    q = query.to_s.strip
    return ds if q.empty?

    ds.where(
      Sequel.|(
        ilike_prefix(:full_name, q),
        ilike_prefix(:department, q),
        ilike_prefix(:position, q),
        ilike_prefix(:location, q),
        ilike_prefix(:requested_by_name, q),
        ilike_prefix(:network_user_name, q),
        ilike_prefix(:helpdesk_user_name, q),
        ilike_contains(:training_note, q),
        ilike_contains(:training_failure_reason, q),
        ilike_contains(:delivery_note, q),
        ilike_contains(:delivery_failure_reason, q)
      )
    )
  end

  def apply_activity_log_search(ds, query)
    q = query.to_s.strip
    return ds if q.empty?

    ds.where(
      Sequel.|(
        ilike_prefix(:employee_name, q),
        ilike_prefix(:operator_name, q),
        ilike_prefix(:field_name, q),
        ilike_contains(:old_value, q),
        ilike_contains(:new_value, q)
      )
    )
  end

  def first_active_user_by_role(role)
    User
      .where(role: role)
      .where(is_active: [true, 1])
      .exclude(email: nil)
      .exclude(email: '')
      .order(:id)
      .first
  end

  def user_by_id_with_email(user_id)
    return nil if user_id.nil?

    User
      .where(id: user_id)
      .where(is_active: [true, 1])
      .exclude(email: nil)
      .exclude(email: '')
      .first
  end

  def user_by_id_with_email_and_role(user_id, *roles)
    return nil if user_id.nil?

    ds = User
      .where(id: user_id)
      .where(is_active: [true, 1])
      .exclude(email: nil)
      .exclude(email: '')

    ds = ds.where(role: roles) unless roles.empty?
    ds.first
  end

  def paginate_dataset(ds, page_param, per_param, default_per: 20, max_per: 100)
    page = [page_param.to_i, 1].max
    per = per_param.to_i
    per = default_per if per <= 0
    per = max_per if per > max_per

    total = ds.count
    rows = ds.limit(per, (page - 1) * per).all

    {
      rows: rows,
      meta: {
        total: total,
        page: page,
        per_page: per,
        pages: (total.to_f / per).ceil,
        has_next_page: (page * per) < total,
        has_prev_page: page > 1
      }
    }
  end

  def send_smtp_mail(to:, subject:, body:)
    smtp_host     = ENV['SMTP_HOST'].to_s.strip
    smtp_port     = ENV.fetch('SMTP_PORT', 465).to_i
    smtp_username = ENV['SMTP_USERNAME'].to_s.strip
    smtp_password = ENV['SMTP_PASSWORD'].to_s
    smtp_domain   = ENV.fetch('SMTP_DOMAIN', 'example.com')
    smtp_from     = ENV.fetch('SMTP_FROM', smtp_username.empty? ? 'no-reply@example.com' : smtp_username)

    smtp_ssl      = ENV.fetch('SMTP_SSL', 'true') == 'true'
    smtp_starttls = ENV.fetch('SMTP_STARTTLS', 'false') == 'true'

    error_json('SMTP configuration is missing', 500) if smtp_host.empty?
    error_json('SMTP username is missing', 500) if smtp_username.empty?
    error_json('SMTP password is missing', 500) if smtp_password.strip.empty?

    message = <<~MAIL
      From: #{smtp_from}
      To: #{to}
      Subject: #{subject}
      MIME-Version: 1.0
      Content-Type: text/plain; charset=UTF-8
      Content-Transfer-Encoding: 8bit

      #{body}
    MAIL

    smtp = Net::SMTP.new(smtp_host, smtp_port)

    if smtp_ssl
      smtp.enable_tls
    elsif smtp_starttls
      smtp.enable_starttls_auto
    end

    smtp.start(smtp_domain, smtp_username, smtp_password, :login) do |connection|
      connection.send_message(message, smtp_from, to)
    end
  end

  def normalize_phone(phone)
    digits = phone.to_s.gsub(/\D/, '')
    return nil if digits.empty?

    if digits.length == 11 && digits.start_with?('0')
      digits = "9#{digits}"
    end

    if digits.length == 10 && digits.start_with?('5')
      digits = "90#{digits}"
    end

    return nil unless digits.match?(/\A90\d{10}\z/)

    digits
  end

  def send_training_sms(phone_number:, full_name:, training_date:, training_time:)
    puts 'SMS SEND STARTED'
    STDOUT.flush

    normalized_phone = normalize_phone(phone_number)
    error_json('A valid phone number is required', 422) if normalized_phone.nil?

    sms_api_url    = ENV['SMS_API_URL'].to_s.strip
    sms_user       = ENV['SMS_USERNAME'].to_s.strip
    sms_password   = ENV['SMS_PASSWORD'].to_s.strip
    sms_originator = ENV['SMS_TRANSMISSION_ID'].to_s.strip

    error_json('SMS_API_URL missing', 500) if sms_api_url.empty?
    error_json('SMS_USERNAME missing', 500) if sms_user.empty?
    error_json('SMS_PASSWORD missing', 500) if sms_password.empty?
    error_json('SMS_TRANSMISSION_ID missing', 500) if sms_originator.empty?

    formatted_date =
      begin
        if training_date.is_a?(Date)
          training_date.strftime('%d.%m.%Y')
        else
          Date.parse(training_date.to_s).strftime('%d.%m.%Y')
        end
      rescue StandardError
        training_date.to_s
      end

    formatted_time = training_time.to_s.strip
    text_message = "Hello #{full_name}, your security training is scheduled for #{formatted_date} at #{formatted_time}."

    uri = URI.parse(sms_api_url)

    form_data = {
      Username: sms_user,
      Password: sms_password,
      TransmissionID: sms_originator,
      Msisdns: normalized_phone,
      Messages: text_message
    }

    http = Net::HTTP.new(uri.host, uri.port)
    http.use_ssl = uri.scheme == 'https'
    http.open_timeout = 10
    http.read_timeout = 20
    http.verify_mode = OpenSSL::SSL::VERIFY_PEER if http.use_ssl?

    request = Net::HTTP::Post.new(uri.request_uri)
    request['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'
    request['Accept'] = '*/*'
    request.set_form_data(form_data)

    response = http.request(request)
    response_body = response.body.to_s.strip

    unless response.is_a?(Net::HTTPSuccess)
      error_json("SMS could not be sent. Provider HTTP #{response.code}: #{response_body}", 502)
    end

    lowered = response_body.downcase
    is_error = lowered.include?('hata') ||
               lowered.include?('error') ||
               lowered.include?('fail') ||
               (response_body.match?(/\A-?\d+\z/) && response_body.to_i < 0)

    if is_error
      error_json("SMS provider rejected the request: #{response_body}", 502)
    end

    {
      success: true,
      phone: normalized_phone,
      message: text_message,
      provider_response: response_body
    }
  end
end

# NOTE: Remaining routes are preserved conceptually; secrets, company-specific values,
# and hardcoded environment defaults were anonymized for safe sharing.
